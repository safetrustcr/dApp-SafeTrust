import type { Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import {
  effectiveStatus,
  getApprovalById,
  toApprovalResponse,
  transitionApproval,
} from '../../services/agent-approvals.js';
import { postAgentEvent } from '../../services/conversation-events.js';
import { requireApprovalId, requireUserSession, type AgentRequest } from './agent-auth.js';

/**
 * POST /api/agent/approvals/:id/approve — guest session only.
 * An agent session gets 403: the deposit is the guest's money (#652).
 */
export const approveApprovalHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  const id = requireApprovalId(req.params.id);
  const row = await getApprovalById(id);
  if (!row) throw new ApiError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found.');
  if (row.user_id !== uid) throw new ApiError(403, 'APPROVAL_FORBIDDEN', 'This approval request belongs to another guest.');
  if (effectiveStatus(row) !== 'pending') {
    throw new ApiError(409, 'APPROVAL_NOT_PENDING', `This request is ${effectiveStatus(row)} and cannot be approved.`);
  }
  const approved = await transitionApproval(row.id, ['pending'], 'approved');
  if (!approved) throw new ApiError(409, 'APPROVAL_NOT_PENDING', 'This request was already decided.');
  console.info('[agent/approvals] approved', { approval_id: approved.id, user_id: uid, ip: req.ip });
  void postAgentEvent('agent_deposit_approved', {
    approvalId: approved.id,
    engagementId: approved.engagement_id,
    apartmentId: approved.apartment_id,
    apartmentName: approved.apartment?.name,
    guestId: approved.user_id,
    amount: toApprovalResponse(approved).deposit,
  });
  return res.status(200).json({ ...toApprovalResponse(approved), status: effectiveStatus(approved) });
});
