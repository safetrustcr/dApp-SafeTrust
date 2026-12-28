/**
 * Agent deposit approval requests (#652, port of backend-SafeTrust#943;
 * guest-signed deposit in #655).
 *
 * The agent asks, the guest decides. Amounts are copied from the escrow and
 * apartment records — never taken from the request body. In the dApp the
 * "reservation" is the escrow engagement, so `reservation_id` in responses
 * carries the engagement id until #651 lands real booking reservations.
 */
import { ApiError } from '../http/api-error.js';
import { formatAmount, toStroops } from './agent-money.js';
import { assertDepositWithinLimit } from './agent-limits.js';
import { hasuraRequest, isUniqueViolation } from './hasura.js';
import { expirePendingActions } from './pending-actions.js';

export type ApprovalStatus = 'pending' | 'approved' | 'declined' | 'expired' | 'used';

export type ApprovalRow = {
  id: string;
  tenant_id: string;
  user_id: string;
  escrow_id: string | null;
  engagement_id: string;
  apartment_id: string | null;
  agent_wallet: string | null;
  deposit_amount: string | number;
  remaining_amount: string | number;
  total_amount: string | number;
  asset_code: string;
  status: ApprovalStatus;
  pending_action_id: string | null;
  tx_hash: string | null;
  expires_at: string;
  decided_at: string | null;
  created_at: string;
  apartment: {
    id: string;
    name: string;
    address: { city?: string; state?: string; country?: string } | null;
    image_urls: string[] | null;
  } | null;
};

export type ApprovalResponse = {
  id: string;
  status: ApprovalStatus;
  reservation_id: string;
  apartment: { id: string; name: string; location: string | null; image_url: string | null } | null;
  check_in: string | null;
  check_out: string | null;
  deposit: string;
  remaining: string;
  total: string;
  currency: string;
  agent_wallet: string | null;
  tx_hash: string | null;
  expires_at: string;
  created_at: string;
};

const FIELDS = `
  id tenant_id user_id escrow_id engagement_id apartment_id agent_wallet
  deposit_amount remaining_amount total_amount asset_code status
  pending_action_id tx_hash expires_at decided_at created_at
  apartment { id name address image_urls }
`;

export const APPROVAL_TTL_MS = 15 * 60_000;

export function toApprovalResponse(row: ApprovalRow): ApprovalResponse {
  const address = row.apartment?.address;
  const location = address
    ? [address.city, address.state, address.country].filter(Boolean).join(', ') || null
    : null;
  return {
    id: row.id,
    status: row.status,
    reservation_id: row.engagement_id,
    apartment: row.apartment
      ? {
          id: row.apartment.id,
          name: row.apartment.name,
          location,
          image_url: row.apartment.image_urls?.[0] ?? null,
        }
      : null,
    check_in: null,
    check_out: null,
    deposit: formatAmount(row.deposit_amount),
    remaining: formatAmount(row.remaining_amount),
    total: formatAmount(row.total_amount),
    currency: row.asset_code,
    agent_wallet: row.agent_wallet,
    tx_hash: row.tx_hash,
    expires_at: row.expires_at,
    created_at: row.created_at,
  };
}

/** A pending/approved request past its expiry reads as expired, job or not. */
export function effectiveStatus(row: Pick<ApprovalRow, 'status' | 'expires_at'>, now = new Date()): ApprovalStatus {
  if ((row.status === 'pending' || row.status === 'approved') && new Date(row.expires_at) <= now) {
    return 'expired';
  }
  return row.status;
}

type EscrowForApproval = {
  id: string;
  engagement_id: string;
  apartment_id: string | null;
  sender_address: string;
  amount: string | number;
  status: string;
  apartment: { id: string; price: string | number } | null;
};

/**
 * Creates a request for an escrow engagement. The guest is whoever registered
 * the escrow's sender wallet; the deposit is the escrow amount and the total
 * is the apartment price (never less than the deposit).
 */
export async function createApprovalRequest(params: {
  engagementId: string;
  agentWallet: string;
  tenantId: string;
  /** Authenticated guest the agent session belongs to; creation is bound to them. */
  guestUserId: string;
  now?: Date;
}): Promise<ApprovalRow> {
  const now = params.now ?? new Date();
  await expireLapsedApprovals(now);

  const data = await hasuraRequest<{
    escrows: EscrowForApproval[];
    user_wallets: { user_id: string }[];
  }>(
    `query EscrowForApproval($engagementId: String!) {
       escrows(where: { engagement_id: { _eq: $engagementId } }, limit: 1) {
         id engagement_id apartment_id sender_address amount status
         apartment { id price }
       }
     }`,
    { engagementId: params.engagementId },
  );
  const escrow = data.escrows[0];
  if (!escrow) throw new ApiError(404, 'RESERVATION_NOT_FOUND', 'No booking found for that reservation_id.');

  const wallets = await hasuraRequest<{ user_wallets: { user_id: string }[] }>(
    `query GuestForWallet($wallet: String!) {
       user_wallets(where: { wallet_address: { _eq: $wallet } }, limit: 1) { user_id }
     }`,
    { wallet: escrow.sender_address },
  );
  const userId = wallets.user_wallets[0]?.user_id;
  if (!userId) {
    throw new ApiError(422, 'GUEST_WALLET_NOT_REGISTERED', 'The guest wallet for this booking is not registered.');
  }
  // An agent may only create approvals for its own guest: without this, an
  // agent for guest A could create (and then poll) guest B's approval and
  // read B's apartment and amounts from the response.
  if (userId !== params.guestUserId) {
    throw new ApiError(403, 'APPROVAL_FORBIDDEN', 'This booking belongs to another guest.');
  }

  const deposit = formatAmount(escrow.amount);
  await assertDepositWithinLimit(userId, deposit);
  const price = escrow.apartment ? toStroops(escrow.apartment.price) : 0n;
  const totalStroops = price > toStroops(deposit) ? price : toStroops(deposit);

  try {
    const inserted = await hasuraRequest<{ insert_agent_approval_requests_one: ApprovalRow }>(
      `mutation CreateApproval($object: agent_approval_requests_insert_input!) {
         insert_agent_approval_requests_one(object: $object) { ${FIELDS} }
       }`,
      {
        object: {
          tenant_id: params.tenantId,
          user_id: userId,
          escrow_id: escrow.id,
          engagement_id: escrow.engagement_id,
          apartment_id: escrow.apartment_id,
          agent_wallet: params.agentWallet,
          deposit_amount: deposit,
          remaining_amount: formatAmount(totalStroops - toStroops(deposit)),
          total_amount: formatAmount(totalStroops),
          asset_code: 'USDC',
          status: 'pending',
          expires_at: new Date(now.getTime() + APPROVAL_TTL_MS).toISOString(),
        },
      },
    );
    return inserted.insert_agent_approval_requests_one;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ApiError(409, 'APPROVAL_ALREADY_LIVE', 'A live approval request already exists for this reservation.');
    }
    throw error;
  }
}

export async function getApprovalById(id: string): Promise<ApprovalRow | null> {
  const data = await hasuraRequest<{ agent_approval_requests: ApprovalRow[] }>(
    `query ApprovalById($id: uuid!) {
       agent_approval_requests(where: { id: { _eq: $id } }, limit: 1) { ${FIELDS} }
     }`,
    { id },
  );
  return data.agent_approval_requests[0] ?? null;
}

export async function listApprovalsForUser(userId: string, status?: string): Promise<ApprovalRow[]> {
  // Declare $status only when the filter uses it: Hasura rejects operations
  // with unused variable declarations.
  const query = status
    ? `query ApprovalsForUser($userId: String!, $status: String!) {
         agent_approval_requests(where: { user_id: { _eq: $userId }, status: { _eq: $status } }, order_by: { created_at: desc }, limit: 50) { ${FIELDS} }
       }`
    : `query ApprovalsForUser($userId: String!) {
         agent_approval_requests(where: { user_id: { _eq: $userId } }, order_by: { created_at: desc }, limit: 50) { ${FIELDS} }
       }`;
  const data = await hasuraRequest<{ agent_approval_requests: ApprovalRow[] }>(
    query,
    status ? { userId, status } : { userId },
  );
  return data.agent_approval_requests;
}

/** Conditional status transition; returns null when the row moved first. */
export async function transitionApproval(
  id: string,
  from: ApprovalStatus[],
  to: ApprovalStatus,
  extra: { pending_action_id?: string; tx_hash?: string } = {},
): Promise<ApprovalRow | null> {
  const data = await hasuraRequest<{
    update_agent_approval_requests: { returning: ApprovalRow[] };
  }>(
    `mutation TransitionApproval($id: uuid!, $from: [String!]!, $set: agent_approval_requests_set_input!) {
       update_agent_approval_requests(
         where: { id: { _eq: $id }, status: { _in: $from } }
         _set: $set
       ) { returning { ${FIELDS} } }
     }`,
    {
      id,
      from,
      set: { status: to, decided_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...extra },
    },
  );
  return data.update_agent_approval_requests.returning[0] ?? null;
}

/**
 * Marks lapsed pending/approved requests expired (also enforced on read) and
 * expires any still-built deposit action linked to them, so an expired
 * approval never leaves a signable XDR behind.
 */
export async function expireLapsedApprovals(now = new Date()): Promise<number> {
  const lapsed = await hasuraRequest<{
    agent_approval_requests: { id: string; pending_action_id: string | null }[];
  }>(
    `query LapsedApprovals($now: timestamptz!) {
       agent_approval_requests(
         where: { status: { _in: ["pending", "approved"] }, expires_at: { _lte: $now } }
       ) { id pending_action_id }
     }`,
    { now: now.toISOString() },
  );
  // One bulk mutation, however many guests lapsed; `submitted` actions are
  // untouched so settlement recovery still works.
  await expirePendingActions(
    lapsed.agent_approval_requests.flatMap((row) => (row.pending_action_id ? [row.pending_action_id] : [])),
  );
  const data = await hasuraRequest<{ update_agent_approval_requests: { affected_rows: number } }>(
    `mutation ExpireLapsedApprovals($now: timestamptz!) {
       update_agent_approval_requests(
         where: { status: { _in: ["pending", "approved"] }, expires_at: { _lte: $now } }
         _set: { status: "expired" }
       ) { affected_rows }
     }`,
    { now: now.toISOString() },
  );
  return data.update_agent_approval_requests.affected_rows;
}

/**
 * The /submit guard (#652): an agent booking may only proceed with an
 * approved, unexpired request, and using it is a one-time transition.
 * #651's submit handler must call this for agent sessions.
 */
export async function consumeApprovedApproval(engagementId: string): Promise<ApprovalRow> {
  await expireLapsedApprovals();
  const data = await hasuraRequest<{ agent_approval_requests: ApprovalRow[] }>(
    `query ApprovedApproval($engagementId: String!) {
       agent_approval_requests(
         where: { engagement_id: { _eq: $engagementId }, status: { _eq: "approved" } }
         limit: 1
       ) { ${FIELDS} }
     }`,
    { engagementId },
  );
  const approved = data.agent_approval_requests[0];
  if (!approved) {
    throw new ApiError(403, 'APPROVAL_REQUIRED', 'approval_required: the guest has not approved this deposit.');
  }
  const used = await transitionApproval(approved.id, ['approved'], 'used');
  if (!used) {
    throw new ApiError(403, 'APPROVAL_REQUIRED', 'approval_required: the approval was already used.');
  }
  return used;
}

/**
 * Records which pending action holds the guest's unsigned deposit XDR.
 * Only an approved, unexpired request may take the link: if the approval
 * lapsed while the XDR was building, this returns false and the caller must
 * expire the built action instead of handing out a signable transaction.
 */
export async function setApprovalPendingAction(
  id: string,
  pendingActionId: string,
  now = new Date(),
): Promise<boolean> {
  const data = await hasuraRequest<{
    update_agent_approval_requests: { affected_rows: number };
  }>(
    `mutation SetApprovalPendingAction($id: uuid!, $pendingActionId: uuid!, $now: timestamptz!) {
       update_agent_approval_requests(
         where: { id: { _eq: $id }, status: { _eq: "approved" }, expires_at: { _gt: $now } }
         _set: { pending_action_id: $pendingActionId, updated_at: $now }
       ) { affected_rows }
     }`,
    { id, pendingActionId, now: now.toISOString() },
  );
  return data.update_agent_approval_requests.affected_rows === 1;
}

/** The approval linked to a pending action, if any (recovery paths). */
export async function getApprovalByPendingAction(pendingActionId: string): Promise<ApprovalRow | null> {
  const data = await hasuraRequest<{ agent_approval_requests: ApprovalRow[] }>(
    `query ApprovalByPendingAction($pendingActionId: uuid!) {
       agent_approval_requests(where: { pending_action_id: { _eq: $pendingActionId } }, limit: 1) { ${FIELDS} }
     }`,
    { pendingActionId },
  );
  return data.agent_approval_requests[0] ?? null;
}

/**
 * Records a paid deposit as `used` from the persisted row. An approval that
 * expired while its submission was in flight still finalizes — the money
 * moved, so `used` is the truth — but a row in any other state (declined, or
 * used by a different transaction) returns null instead of a fabricated
 * success.
 */
export type FinalizedApproval = {
  approval: ApprovalRow;
  /**
   * True only for the call whose conditional update actually moved the
   * approval to `used`. A same-hash replay (including a concurrent recovery
   * that lost the transition) succeeds with `transitioned: false`, so
   * callers can notify exactly once instead of once per replay.
   */
  transitioned: boolean;
};

export async function finalizeUsedApproval(id: string, txHash: string): Promise<FinalizedApproval | null> {
  const used = await transitionApproval(id, ['approved', 'expired'], 'used', { tx_hash: txHash });
  if (used) return { approval: used, transitioned: true };
  const current = await getApprovalById(id);
  return current?.status === 'used' && current.tx_hash === txHash
    ? { approval: current, transitioned: false }
    : null;
}
