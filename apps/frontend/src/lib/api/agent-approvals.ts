import { getAuthenticatedApi, postAuthenticatedApi } from './client';

/**
 * Agent-payment approval requests: an agent proposes paying a reservation's
 * deposit, and the guest approves by signing the deposit transaction with
 * their own wallet. The API builds the unsigned XDR and submits the signed
 * one — the browser never holds a signing key for the guest.
 *
 * Errors arrive as problem+json ({ detail }) or { error }; the shared client
 * already maps both onto ApiClientError.message.
 */

export type AgentApprovalStatus =
  | 'pending'
  | 'approved'
  | 'declined'
  | 'expired'
  | 'used';

/** Amounts may arrive as decimal strings or numbers; display code handles both. */
export type AgentApprovalAmount = string | number;

export type AgentApprovalApartment = {
  id: string;
  name: string;
  location: string | null;
  image_url: string | null;
};

export type AgentApproval = {
  id: string;
  status: AgentApprovalStatus;
  reservation_id: string | null;
  apartment: AgentApprovalApartment | null;
  check_in: string | null;
  check_out: string | null;
  /** Deposit the guest is being asked to sign for. */
  deposit: AgentApprovalAmount;
  /** Amount still owed after the deposit. */
  remaining: AgentApprovalAmount;
  total: AgentApprovalAmount;
  currency: string;
  expires_at: string;
  created_at: string;
  tx_hash: string | null;
};

export type ApproveAgentApprovalResponse = {
  unsigned_xdr: string;
  pending_action_id: string;
  approval: AgentApproval;
};

export type ConfirmAgentApprovalResponse = {
  approval: AgentApproval;
  tx_hash: string;
  status: 'used';
};

function approvalPath(id: string): string {
  return `/api/agent/approvals/${encodeURIComponent(id)}`;
}

export async function getApproval(id: string): Promise<AgentApproval> {
  return getAuthenticatedApi<AgentApproval>(approvalPath(id));
}

/** Builds the unsigned deposit transaction for the guest wallet to sign. */
export async function approveApproval(
  id: string,
): Promise<ApproveAgentApprovalResponse> {
  return postAuthenticatedApi<ApproveAgentApprovalResponse>(
    `${approvalPath(id)}/approve`,
    {},
  );
}

/** Submits the guest-signed XDR; the API verifies and sends it. */
export async function confirmApproval(
  id: string,
  signedXdr: string,
): Promise<ConfirmAgentApprovalResponse> {
  return postAuthenticatedApi<ConfirmAgentApprovalResponse>(
    `${approvalPath(id)}/confirm`,
    { signed_xdr: signedXdr },
  );
}

export async function declineApproval(id: string): Promise<AgentApproval> {
  return postAuthenticatedApi<AgentApproval>(`${approvalPath(id)}/decline`, {});
}
