import type { Request, Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import { InvalidXdrError, isSignedBy, transactionHash } from '../../lib/stellar-xdr.js';
import {
  claimForSubmission,
  getPendingActionByHash,
  isExpired,
  releaseClaim,
} from '../../services/pending-actions.js';
import { holdRoomForSubmission } from '../../services/hotel-reservation-escrow.js';
import { trustlessWorkRequest } from '../../services/trustlesswork.js';
import { applySubmittedAction } from './submitted-effects.js';

type AuthedRequest = Request & { user?: { uid: string } };

type SendTransactionTWResponse = {
  status?: string;
  message?: string;
  contractId?: string;
  escrow?: { contractId?: string };
};

/**
 * POST /api/escrow/send-transaction  { signedXdr }
 *
 * Nothing else in the body is read. The action, escrow, signer and parameters
 * come from the escrow_pending_actions row whose tx_hash matches the signed XDR.
 */
export const sendTransactionHandler = asyncHandler(async (req: AuthedRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first.');

  const signedXdr = req.body?.signedXdr;
  if (typeof signedXdr !== 'string' || signedXdr.trim() === '') {
    throw new ApiError(400, 'SIGNED_XDR_REQUIRED', 'signedXdr is required.');
  }

  let txHash: string;
  try {
    txHash = transactionHash(signedXdr);
  } catch (err) {
    if (err instanceof InvalidXdrError) throw new ApiError(400, 'INVALID_XDR', err.message);
    throw err;
  }

  const pending = await getPendingActionByHash(txHash);
  if (!pending) {
    throw new ApiError(404, 'UNKNOWN_TRANSACTION', 'Unknown transaction. Build it through SafeTrust first.');
  }
  if (pending.built_for_uid !== uid) {
    throw new ApiError(403, 'TRANSACTION_NOT_YOURS', 'This transaction was built for another user.');
  }
  // Agent deposits are approval-aware: only /api/agent/approvals/:id/confirm
  // may submit them, so the approval is checked and consumed exactly once.
  // The generic route must never fund one behind the approval's back.
  if (pending.action === 'agent_deposit') {
    throw new ApiError(409, 'AGENT_DEPOSIT_REQUIRES_CONFIRM', 'This deposit must be confirmed through the agent approval it belongs to.');
  }
  if (pending.status === 'submitted' || pending.status === 'confirmed') {
    // Idempotent replay: same answer, no second call to Trustless Work.
    return res.status(200).json(replayBody(pending, txHash));
  }
  if (pending.status !== 'built' || isExpired(pending)) {
    throw new ApiError(410, 'TRANSACTION_EXPIRED', 'Transaction expired. Build it again.');
  }
  if (!isSignedBy(signedXdr, pending.signer_address)) {
    throw new ApiError(400, 'MISSING_SIGNATURE', 'The transaction is not signed by the wallet that holds this escrow role.');
  }

  // Never take a guest's money for a room another guest may already have.
  if (pending.action === 'initialize' || pending.action === 'fund') {
    await holdRoomForSubmission(pending.engagement_id);
  }

  // Claim before calling Trustless Work: concurrent duplicates can't double-submit.
  const claimed = await claimForSubmission(pending.id);
  if (!claimed) {
    const latest = await getPendingActionByHash(txHash);
    return res.status(200).json(replayBody(latest ?? pending, txHash));
  }

  let twResult: SendTransactionTWResponse;
  try {
    twResult = await trustlessWorkRequest<SendTransactionTWResponse>('/helper/send-transaction', {
      method: 'POST',
      body: { signedXdr },
    });
  } catch (err) {
    // The signed XDR may already be on the ledger (timeout after broadcast).
    // Keep the claim consistent with the ambiguous outcome by releasing it so
    // the user can retry or recover via the tx hash, and surface txHash in the
    // Problem Details body so the client can run recover-from-txhash.
    await releaseClaim(pending.id);
    throw withTxHash(err, txHash);
  }

  const contractId = pending.action === 'initialize'
    ? twResult.contractId ?? twResult.escrow?.contractId ?? pending.contract_id
    : pending.contract_id;
  try {
    await applySubmittedAction(pending, { txHash, contractId, twResult });
  } catch (err) {
    // Trustless Work accepted the transaction but the local escrow record could
    // not be updated. Hand the submission back so the ledger-confirmed
    // recover-from-txhash route can retry the update, and tell the client the
    // on-chain transaction is not lost.
    await releaseClaim(pending.id);
    throw withTxHash(
      new ApiError(
        502,
        'ESCROW_SYNC_FAILED',
        'The transaction was accepted on the ledger but the escrow record could not be updated. Retry with recover-from-txhash.',
        { retryable: true, cause: err },
      ),
      txHash,
    );
  }

  return res.status(200).json({
    txHash,
    status: 'submitted',
    action: pending.action,
    engagementId: pending.engagement_id,
    contractId,
  });
});

/**
 * Puts the broadcast tx hash in the RFC 7807 Problem Details body so the client
 * can run recover-from-txhash when a submit's outcome is ambiguous. Upstream
 * failures are wrapped so no raw Trustless Work payload reaches the browser.
 */
function withTxHash(error: unknown, txHash: string): ApiError {
  const apiError = error instanceof ApiError
    ? error
    : new ApiError(
        502,
        'TRUSTLESS_WORK_SUBMIT_FAILED',
        'The transaction was not confirmed by Trustless Work. Recover it by hash before retrying.',
        { retryable: true, cause: error },
      );
  apiError.problemDetails.txHash = txHash;
  return apiError;
}

function replayBody(row: { status: string; action: string; engagement_id: string; contract_id: string | null }, txHash: string) {
  return {
    txHash,
    status: row.status,
    action: row.action,
    engagementId: row.engagement_id,
    contractId: row.contract_id,
    replay: true,
  };
}
