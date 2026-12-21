import type { Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import {
  createApprovalRequest,
  effectiveStatus,
  expireLapsedApprovals,
  getApprovalById,
  listApprovalsForUser,
  toApprovalResponse,
  transitionApproval,
  type ApprovalRow,
} from '../../services/agent-approvals.js';
import { postAgentEvent } from '../../services/conversation-events.js';
import { expirePendingAction } from '../../services/pending-actions.js';
import { requireAgentSession, requireApprovalId, requireUid, requireUserSession, type AgentRequest } from './agent-auth.js';

function present(row: ApprovalRow) {
  return { ...toApprovalResponse(row), status: effectiveStatus(row) };
}

async function loadOwned(req: AgentRequest, id: string): Promise<ApprovalRow> {
  const uid = requireUid(req);
  const row = await getApprovalById(id);
  if (!row) throw new ApiError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found.');
  const isOwner = row.user_id === uid;
  const isRequestingAgent = req.user?.actor === 'agent' && row.agent_wallet === req.user.agent_wallet;
  if (!isOwner && !isRequestingAgent) {
    throw new ApiError(403, 'APPROVAL_FORBIDDEN', 'This approval request belongs to another guest.');
  }
  return row;
}

function logDecision(action: string, row: ApprovalRow, req: AgentRequest): void {
  console.info(`[agent/approvals] ${action}`, {
    approval_id: row.id,
    user_id: row.user_id,
    actor: req.user?.actor ?? 'user',
    ip: req.ip,
  });
}

/** POST /api/agent/approvals { reservation_id } — agent session only. */
export const createApprovalHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const { uid, agentWallet } = requireAgentSession(req);
  const reservationId = req.body?.reservation_id ?? req.body?.engagement_id;
  if (typeof reservationId !== 'string' || reservationId.trim() === '') {
    throw new ApiError(400, 'RESERVATION_ID_REQUIRED', 'reservation_id is required.');
  }
  const row = await createApprovalRequest({
    engagementId: reservationId,
    agentWallet,
    guestUserId: uid,
    tenantId: req.tenant ?? 'safetrust',
  });
  void postAgentEvent('agent_booking_created', {
    approvalId: row.id,
    engagementId: row.engagement_id,
    apartmentId: row.apartment_id,
    apartmentName: row.apartment?.name,
    guestId: row.user_id,
    amount: present(row).deposit,
    expiresAt: row.expires_at,
  });
  return res.status(201).json(present(row));
});

/** GET /api/agent/approvals/:id — the agent polls this; the owner may read. */
export const getApprovalHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const row = await loadOwned(req, requireApprovalId(req.params.id));
  return res.status(200).json(present(row));
});

/** GET /api/agent/approvals?status=pending — guest session only. */
export const listApprovalsHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  await expireLapsedApprovals();
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const rows = await listApprovalsForUser(uid, status);
  return res.status(200).json({ approvals: rows.map(present) });
});

/** POST /api/agent/approvals/:id/decline — guest session only. */
export const declineApprovalHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  requireUserSession(req);
  const row = await loadOwned(req, requireApprovalId(req.params.id));
  if (effectiveStatus(row) !== 'pending') {
    throw new ApiError(409, 'APPROVAL_NOT_PENDING', `This request is ${effectiveStatus(row)} and cannot be declined.`);
  }
  const declined = await transitionApproval(row.id, ['pending'], 'declined');
  if (!declined) throw new ApiError(409, 'APPROVAL_NOT_PENDING', 'This request was already decided.');
  // Declining leaves no signable pending action behind (#655).
  if (declined.pending_action_id) await expirePendingAction(declined.pending_action_id);
  logDecision('declined', declined, req);
  void postAgentEvent('agent_deposit_declined', {
    approvalId: declined.id,
    engagementId: declined.engagement_id,
    apartmentId: declined.apartment_id,
    apartmentName: declined.apartment?.name,
    guestId: declined.user_id,
  });
  return res.status(200).json(present(declined));
});
