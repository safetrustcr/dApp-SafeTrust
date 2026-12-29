export type AgentApiOptions = {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

async function request<T>(path: string, options: AgentApiOptions = {}, init: RequestInit = {}): Promise<T> {
  const baseUrl = options.baseUrl ?? '/api';
  const response = await (options.fetchImpl ?? fetch)(`${baseUrl}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (response.status === 401) throw new Error('login_required');
  if (response.status === 403) throw new Error('permission_denied');
  if (!response.ok) throw new Error(`agent_api_${response.status}`);
  return response.json() as Promise<T>;
}

export async function getActivity(options: AgentApiOptions = {}) {
  return request('/v1/agent/activity', options);
}
export async function listApprovals(options: AgentApiOptions = {}) {
  return request('/v1/agent/approvals', options);
}
export async function getApproval(id: string, options: AgentApiOptions = {}) {
  return request(`/v1/agent/approvals/${encodeURIComponent(id)}`, options);
}
export async function declineApproval(id: string, options: AgentApiOptions = {}) {
  return request(`/v1/agent/approvals/${encodeURIComponent(id)}/decline`, options, { method: 'POST' });
}
export async function getLimits(options: AgentApiOptions = {}) {
  return request('/v1/agent/limits', options);
}
export async function putLimits(body: unknown, options: AgentApiOptions = {}) {
  return request('/v1/agent/limits', options, { method: 'PUT', body: JSON.stringify(body) });
}
export async function listAgentWallets(options: AgentApiOptions = {}) {
  return request<{ wallets: unknown[] }>('/v1/agent/wallets', options);
}
export async function linkAgentWallet(body: unknown, options: AgentApiOptions = {}) {
  return request('/v1/agent/wallets', options, { method: 'POST', body: JSON.stringify(body) });
}
export async function revokeAgentWallet(id: string, options: AgentApiOptions = {}) {
  return request(`/v1/agent/wallets/${encodeURIComponent(id)}`, options, { method: 'DELETE' });
}
