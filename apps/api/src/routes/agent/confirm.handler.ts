import type { Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import { InvalidXdrError, isSignedBy, transactionHash } from '../../lib/stellar-xdr.js';
import {
  effectiveStatus,
  finalizeUsedApproval,
  getApprovalById,
  toApprovalResponse,
  type ApprovalRow,
} from '../../services/agent-approvals.js';
import { postAgentEvent } from '../../services/conversation-events.js';
import { holdRoomForSubmission } from '../../services/hotel-reservation-escrow.js';
import {
  claimForSubmission,
  getPendingActionByHash,
  isExpired,
  markConfirmed,
  markFailed,
  releaseClaim,
  type PendingAction,
} from '../../services/pending-actions.js';
import { confirmTransaction } from '../../services/stellar-confirm.js';
import { TrustlessWorkRequestError, trustlessWorkRequest } from '../../services/trustlesswork.js';
import { applySubmittedAction } from '../escrow/submitted-effects.js';
import { requireApprovalId, requireUserSession, type AgentRequest } from './agent-auth.js';

/**
 * POST /api/agent/approvals/:id/confirm { signed_xdr } — guest session only.
 *
 * The signed XDR is accepted only when its hash matches the pending action
 * built for this approval and it is signed by the guest's wallet. On submit
 * the approval becomes `used` exactly once; the agent polls GET /:id and
 * sees `used` plus the tx hash. An agent session gets 403 — in this flow
 * the agent never submits the deposit (#655).
 *
 * A claim (`submitted`) is not a paid deposit: a second confirm while the
 * first is in flight gets ACTION_IN_FLIGHT, and only a ledger-confirmed
 * outcome finalizes the approval. If Trustless Work accepted the transaction
 * but the local effects failed, the claim is kept (not released) and a retry
 * of this endpoint completes the remaining effects from the ledger result.
 */
export const confirmApprovalHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  const id = requireApprovalId(req.params.id);
  const signedXdr = req.body?.signed_xdr ?? req.body?.signedXdr;
  if (typeof signedXdr !== 'string' || signedXdr.trim() === '') {
    throw new ApiError(400, 'SIGNED_XDR_REQUIRED', 'signed_xdr is required.');
  }

  const row = await getApprovalById(id);
  if (!row) throw new ApiError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found.');
  if (row.user_id !== uid) throw new ApiError(403, 'APPROVAL_FORBIDDEN', 'This approval request belongs to another guest.');

  let txHash: string;
  try {
    txHash = transactionHash(signedXdr);
  } catch (err) {
    if (err instanceof InvalidXdrError) throw new ApiError(400, 'INVALID_XDR', err.message);
    throw err;
  }

  if (row.status === 'used' && row.tx_hash === txHash) {
    return res.status(200).json({ approval: toApprovalResponse(row), tx_hash: txHash, status: 'used', replay: true });
  }

  const pending = await getPendingActionByHash(txHash);
  if (
    !pending ||
    pending.id !== row.pending_action_id ||
    pending.action !== 'agent_deposit' ||
    pending.built_for_uid !== uid
  ) {
    throw new ApiError(400, 'HASH_MISMATCH', 'The signed transaction does not match the pending action for this approval.');
  }

  // An earlier confirm already claimed (or finished) this submission. The
  // approval may have expired in the meantime; the ledger decides whether
  // the deposit actually landed before anything is marked used.
  if (pending.status === 'submitted' || pending.status === 'confirmed') {
    return res.status(200).json(await settleSubmitted(row, pending, txHash, req));
  }

  if (effectiveStatus(row) !== 'approved') {
    throw new ApiError(409, 'APPROVAL_NOT_APPROVED', `This request is ${effectiveStatus(row)}; approve it before confirming.`);
  }
  if (pending.status !== 'built' || isExpired(pending)) {
    throw new ApiError(410, 'TRANSACTION_EXPIRED', 'Transaction expired. Approve again to rebuild it.');
  }
  if (!isSignedBy(signedXdr, pending.signer_address)) {
    throw new ApiError(400, 'MISSING_SIGNATURE', 'The transaction is not signed by the guest wallet.');
  }

  // Never take a guest's money for a hotel room another guest may already
  // have: check (and extend) the hold before claiming, as the generic
  // send-transaction path does. No-op for apartment engagements.
  await holdRoomForSubmission(row.engagement_id);

  const claimed = await claimForSubmission(pending.id);
  if (!claimed) {
    throw new ApiError(409, 'ACTION_IN_FLIGHT', 'This deposit is already being submitted.');
  }

  let twResult: unknown;
  try {
    twResult = await trustlessWorkRequest('/helper/send-transaction', {
      method: 'POST',
      body: { signedXdr },
    });
  } catch (err) {
    // Release the claim only when Trustless Work definitively rejected the
    // submission before acceptance. On an outcome-unknown error (timeout,
    // network, upstream 5xx/429) it may already have accepted and broadcast
    // the transaction: keep the claim `submitted` so a retry reaches
    // settleSubmitted and the ledger decides, instead of the action looking
    // unsubmitted (and terminally expired) while the deposit landed.
    if (isDefinitiveRejection(err)) {
      await releaseClaim(pending.id);
    }
    throw withTxHash(
      err instanceof ApiError
        ? err
        : new ApiError(502, 'TRUSTLESS_WORK_SUBMIT_FAILED', 'The deposit was not confirmed by Trustless Work. Recover it by hash before retrying.', {
            retryable: true,
            cause: err,
          }),
      txHash,
    );
  }

  try {
    await applySubmittedAction(pending, { txHash, contractId: pending.contract_id, twResult });
  } catch (err) {
    // Trustless Work accepted the transaction but the local effects did not
    // all commit. Keep the claim: releasing it would lose the accepted
    // submission. A retry of /confirm (or recover-from-txhash) completes the
    // remaining effects once the ledger confirms the transaction.
    throw withTxHash(
      new ApiError(502, 'ESCROW_SYNC_FAILED', 'The deposit was accepted but the escrow record could not be updated. Retry confirm to finish recording it.', {
        retryable: true,
        cause: err,
      }),
      txHash,
    );
  }
  await markConfirmed(pending.id);

  const finalized = await finalizeUsedApproval(row.id, txHash);
  if (!finalized) throw notFinalized(txHash);
  logConfirmed(row, uid, txHash, req, finalized.transitioned);
  return res.status(200).json({ approval: toApprovalResponse(finalized.approval), tx_hash: txHash, status: 'used' });
});

/**
 * Settles a confirm retry for an already-claimed submission: in-flight
 * claims report ACTION_IN_FLIGHT, ledger-confirmed ones complete any
 * remaining effects and finalize the approval, ledger-failed ones fail the
 * pending action without touching the approval.
 */
async function settleSubmitted(row: ApprovalRow, pending: PendingAction, txHash: string, req: AgentRequest) {
  if (pending.status === 'submitted') {
    const confirmation = await confirmTransaction(txHash);
    if (confirmation === 'unknown') {
      throw new ApiError(409, 'ACTION_IN_FLIGHT', 'This deposit is already being submitted.');
    }
    if (confirmation === 'failed') {
      await markFailed(pending.id);
      throw withTxHash(
        new ApiError(409, 'TRANSACTION_FAILED', 'The deposit transaction failed on the ledger. Approve again to rebuild it.'),
        txHash,
      );
    }
    try {
      await applySubmittedAction(pending, { txHash, contractId: pending.contract_id, twResult: null });
    } catch (err) {
      throw withTxHash(
        new ApiError(502, 'ESCROW_SYNC_FAILED', 'The deposit was accepted but the escrow record could not be updated. Retry confirm to finish recording it.', {
          retryable: true,
          cause: err,
        }),
        txHash,
      );
    }
    await markConfirmed(pending.id);
  }

  const finalized = await finalizeUsedApproval(row.id, txHash);
  if (!finalized) throw notFinalized(txHash);
  logConfirmed(row, row.user_id, txHash, req, finalized.transitioned);
  return { approval: toApprovalResponse(finalized.approval), tx_hash: txHash, status: 'used' as const, replay: true };
}

function logConfirmed(row: ApprovalRow, uid: string, txHash: string, req: AgentRequest, transitioned: boolean): void {
  console.info('[agent/approvals] deposit confirmed', { approval_id: row.id, user_id: uid, tx_hash: txHash, ip: req.ip });
  // A same-hash replay that did not own the transition must not re-notify.
  if (!transitioned) return;
  void postAgentEvent('agent_deposit_approved', {
    approvalId: row.id,
    engagementId: row.engagement_id,
    apartmentId: row.apartment_id,
    apartmentName: row.apartment?.name,
    guestId: row.user_id,
    amount: toApprovalResponse(row).deposit,
  });
}

/** The deposit landed but the approval row is in a state that cannot finalize. */
function notFinalized(txHash: string): ApiError {
  return withTxHash(
    new ApiError(409, 'APPROVAL_NOT_FINALIZED', 'The deposit was submitted but the approval could not be marked used. Recover it by hash.', {
      retryable: true,
    }),
    txHash,
  );
}

/**
 * Whether a Trustless Work submit error proves the transaction was not
 * accepted: an upstream 4xx rejection (mapped to 422, 429 excluded upstream)
 * or missing configuration (500, request never sent). Timeouts (504),
 * upstream 5xx/429/non-JSON (502) and transport errors leave the outcome
 * unknown — the transaction may have been broadcast.
 */
function isDefinitiveRejection(err: unknown): boolean {
  return (
    err instanceof TrustlessWorkRequestError &&
    (err.statusCode === 422 || err.statusCode === 500)
  );
}

function withTxHash(error: ApiError, txHash: string): ApiError {
  error.problemDetails.txHash = txHash;
  return error;
}
