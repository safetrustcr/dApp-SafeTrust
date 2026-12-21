import type { Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import {
  effectiveStatus,
  getApprovalById,
  setApprovalPendingAction,
  toApprovalResponse,
  transitionApproval,
} from '../../services/agent-approvals.js';
import { assertHotelEngagementPayable } from '../../services/hotel-reservation-escrow.js';
import { capPendingActionExpiry, expirePendingAction } from '../../services/pending-actions.js';
import { buildEscrowAction } from '../escrow/build-escrow-action.js';
import { requireApprovalId, requireUserSession, type AgentRequest } from './agent-auth.js';

/**
 * POST /api/agent/approvals/:id/approve — guest session only (#655).
 *
 * Approving builds the deposit XDR for the GUEST's wallet (the escrow
 * approver) and records it in escrow_pending_actions as `agent_deposit`.
 * The agent never holds the deposit key and never submits this deposit;
 * the guest signs and calls /confirm. Re-approving an approved request
 * rebuilds/reuses the unsigned XDR so a closed wallet prompt can retry.
 */
export const approveApprovalHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  const id = requireApprovalId(req.params.id);
  const row = await getApprovalById(id);
  if (!row) throw new ApiError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found.');
  if (row.user_id !== uid) throw new ApiError(403, 'APPROVAL_FORBIDDEN', 'This approval request belongs to another guest.');

  const status = effectiveStatus(row);
  if (status !== 'pending' && status !== 'approved') {
    throw new ApiError(409, 'APPROVAL_NOT_PENDING', `This request is ${status} and cannot be approved.`);
  }

  let approved = row;
  if (status === 'pending') {
    const transitioned = await transitionApproval(row.id, ['pending'], 'approved');
    if (!transitioned) throw new ApiError(409, 'APPROVAL_NOT_PENDING', 'This request was already decided.');
    approved = transitioned;
    console.info('[agent/approvals] approved', { approval_id: approved.id, user_id: uid, ip: req.ip });
  }

  // No point asking the guest to sign for a hotel room whose hold lapsed.
  await assertHotelEngagementPayable(approved.engagement_id);

  const deposit = toApprovalResponse(approved).deposit;
  const built = await buildEscrowAction({
    uid,
    engagementId: approved.engagement_id,
    action: 'agent_deposit',
    requestHash: approved.id,
    maxExpiresAt: new Date(approved.expires_at),
    request: ({ signer, escrow }) => ({
      path: '/escrow/single-release/fund-escrow',
      body: { contractId: escrow.contract_id, signer, amount: Number(deposit) },
      payload: { amount: Number(deposit), approvalId: approved.id },
    }),
  });
  // A reused action may carry a later expiry than this approval; cap it so
  // the signable XDR never outlives the approval window.
  await capPendingActionExpiry(built.pendingActionId, new Date(approved.expires_at));
  const linked = await setApprovalPendingAction(approved.id, built.pendingActionId);
  if (!linked) {
    // The approval expired while the XDR was building: kill the built action
    // and refuse instead of returning a signable transaction for it.
    await expirePendingAction(built.pendingActionId);
    throw new ApiError(409, 'APPROVAL_EXPIRED', 'This request expired before the deposit could be built. Ask the agent to send a new one.');
  }

  return res.status(200).json({
    unsigned_xdr: built.unsignedXdr,
    pending_action_id: built.pendingActionId,
    network_passphrase: built.networkPassphrase,
    approval: { ...toApprovalResponse(approved), status: 'approved' },
  });
});
