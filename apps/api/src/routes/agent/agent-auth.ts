import type { Request } from 'express';
import { ApiError } from '../../http/api-error.js';

export type AgentRequest = Request & {
  user?: { uid: string; actor?: 'user' | 'agent'; agent_wallet?: string };
  tenant?: string;
};

export function requireUid(req: AgentRequest): string {
  const uid = req.user?.uid;
  if (!uid) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first.');
  return uid;
}

/** Guest-only actions: an agent session can never decide or set limits. */
export function requireUserSession(req: AgentRequest): string {
  const uid = requireUid(req);
  if (req.user?.actor === 'agent') {
    throw new ApiError(403, 'AGENT_SESSION_FORBIDDEN', 'An agent session cannot perform this action; the guest must do it.');
  }
  return uid;
}

export function requireAgentSession(req: AgentRequest): { uid: string; agentWallet: string } {
  const uid = requireUid(req);
  if (req.user?.actor !== 'agent') {
    throw new ApiError(403, 'AGENT_SESSION_REQUIRED', 'Only an agent session can perform this action.');
  }
  const agentWallet = req.user.agent_wallet;
  if (!agentWallet) {
    throw new ApiError(403, 'AGENT_WALLET_MISSING', 'The agent session has no agent_wallet claim.');
  }
  return { uid, agentWallet };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requireApprovalId(value: unknown): string {
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw new ApiError(400, 'INVALID_APPROVAL_ID', 'Approval id must be a UUID.');
  }
  return value;
}
