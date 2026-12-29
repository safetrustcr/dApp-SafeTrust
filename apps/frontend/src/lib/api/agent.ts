import type { AgentApproval } from './agent-approvals';
import { getAuthenticatedApi, postAuthenticatedApi } from './client';

/** Agent activity, approvals and spending limits, served by apps/api under /api/agent. */

export type AgentLimits = {
  max_per_call: string;
  session_budget: string;
  max_deposit: string;
  currency: string;
  updated_at: string | null;
};

export type AgentLimitsInput = Pick<AgentLimits, 'max_per_call' | 'session_budget' | 'max_deposit'>;

export type AgentActivityResponse = {
  wallet: { address: string; network: string } | null;
  budget: { spent: string; limit: string; currency: string; window: 'last_session' };
  payments: {
    id: string;
    kind: string;
    protocol: string;
    amount: string;
    status: string;
    tx_hash: string | null;
    apartment_name: string | null;
    reservation_id: string | null;
    created_at: string;
  }[];
  approvals: AgentApproval[];
  next_cursor: string | null;
};

export async function getActivity(): Promise<AgentActivityResponse> {
  return getAuthenticatedApi<AgentActivityResponse>('/api/agent/activity');
}

export async function listApprovals(): Promise<{ approvals: AgentApproval[] }> {
  return getAuthenticatedApi<{ approvals: AgentApproval[] }>('/api/agent/approvals');
}

export async function getLimits(): Promise<AgentLimits> {
  return getAuthenticatedApi<AgentLimits>('/api/agent/limits');
}

export async function putLimits(limits: AgentLimitsInput): Promise<AgentLimits> {
  return postAuthenticatedApi<AgentLimits>('/api/agent/limits', limits, { method: 'PUT' });
}
