import type { Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import { InvalidXdrError, isSignedBy, transactionHash } from '../../lib/stellar-xdr.js';
import {
  effectiveStatus,
  getApprovalById,
  toApprovalResponse,
  transitionApproval,
} from '../../services/agent-approvals.js';
import { postAgentEvent } from '../../services/conversation-events.js';
import {
  claimForSubmission,
  getPendingActionByHash,
  isExpired,
  releaseClaim,
} from '../../services/pending-actions.js';
import { trustlessWorkRequest } from '../../services/trustlesswork.js';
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
  if (effectiveStatus(row) !== 'approved') {
    throw new ApiError(409, 'APPROVAL_NOT_APPROVED', `This request is ${effectiveStatus(row)}; approve it before confirming.`);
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
  if (pending.status === 'submitted' || pending.status === 'confirmed') {
    const used = await transitionApproval(row.id, ['approved'], 'used', { tx_hash: txHash });
    return res.status(200).json({
      approval: toApprovalResponse(used ?? { ...row, status: 'used', tx_hash: txHash }),
      tx_hash: txHash,
      status: 'used',
      replay: true,
    });
  }
  if (pending.status !== 'built' || isExpired(pending)) {
    throw new ApiError(410, 'TRANSACTION_EXPIRED', 'Transaction expired. Approve again to rebuild it.');
  }
  if (!isSignedBy(signedXdr, pending.signer_address)) {
    throw new ApiError(400, 'MISSING_SIGNATURE', 'The transaction is not signed by the guest wallet.');
  }

  const claimed = await claimForSubmission(pending.id);
  if (!claimed) {
    throw new ApiError(409, 'ACTION_IN_FLIGHT', 'This deposit is already being submitted.');
  }

  try {
    const twResult = await trustlessWorkRequest('/helper/send-transaction', {
      method: 'POST',
      body: { signedXdr },
    });
    await applySubmittedAction(pending, { txHash, contractId: pending.contract_id, twResult });
  } catch (err) {
    await releaseClaim(pending.id);
    throw err instanceof ApiError
      ? err
      : new ApiError(502, 'TRUSTLESS_WORK_SUBMIT_FAILED', 'The deposit was not confirmed by Trustless Work. Recover it by hash before retrying.', {
          retryable: true,
          cause: err,
        });
  }

  const used = await transitionApproval(row.id, ['approved'], 'used', { tx_hash: txHash });
  const finalRow = used ?? { ...row, status: 'used' as const, tx_hash: txHash };
  console.info('[agent/approvals] deposit confirmed', { approval_id: row.id, user_id: uid, tx_hash: txHash, ip: req.ip });
  void postAgentEvent('agent_deposit_approved', {
    approvalId: row.id,
    engagementId: row.engagement_id,
    apartmentId: row.apartment_id,
    apartmentName: row.apartment?.name,
    guestId: row.user_id,
    amount: toApprovalResponse(row).deposit,
  });
  return res.status(200).json({ approval: toApprovalResponse(finalRow), tx_hash: txHash, status: 'used' });
});
