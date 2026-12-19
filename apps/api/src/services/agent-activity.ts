/**
 * Agent activity feed (#652, port of backend-SafeTrust#945): wallet, budget,
 * paid calls and open approvals in one read for the guest's agent screen.
 *
 * Session rule (documented in docs/agent/README.md): the latest session is
 * the run of payments ending at the newest one with no gap over 2 hours;
 * budget.spent totals its non-failed payments.
 */
import { formatAmount, toStroops } from './agent-money.js';
import { getAgentLimits } from './agent-limits.js';
import { listApprovalsForUser, toApprovalResponse, type ApprovalResponse } from './agent-approvals.js';
import { hasuraRequest } from './hasura.js';

export type AgentPayment = {
  id: string;
  kind: string;
  protocol: string;
  amount: string;
  status: string;
  tx_hash: string | null;
  apartment_name: string | null;
  reservation_id: string | null;
  created_at: string;
};

export type AgentActivity = {
  wallet: { address: string; network: string } | null;
  budget: { spent: string; limit: string; currency: string; window: 'last_session' };
  payments: AgentPayment[];
  approvals: ApprovalResponse[];
  next_cursor: string | null;
};

type PaymentRow = Omit<AgentPayment, 'amount'> & { amount: string | number; agent_wallet: string | null };

const SESSION_GAP_MS = 2 * 60 * 60_000;
const PAYMENT_FIELDS = 'id kind protocol amount status tx_hash apartment_name reservation_id agent_wallet created_at';

export function encodeCursor(row: Pick<PaymentRow, 'created_at' | 'id'>): string {
  return Buffer.from(`${row.created_at}|${row.id}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
  try {
    const [createdAt, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
    if (!createdAt || !id || Number.isNaN(Date.parse(createdAt))) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

/** Total of non-failed payments in the latest session (2-hour gap rule). */
export function sessionSpent(rows: Pick<PaymentRow, 'amount' | 'status' | 'created_at'>[]): string {
  let total = 0n;
  let previous: number | null = null;
  for (const row of rows) {
    const at = new Date(row.created_at).getTime();
    if (previous !== null && previous - at > SESSION_GAP_MS) break;
    previous = at;
    if (row.status !== 'failed') total += toStroops(row.amount);
  }
  return formatAmount(total);
}

export async function getAgentActivity(
  userId: string,
  options: { limit?: number; cursor?: string; status?: string } = {},
): Promise<AgentActivity> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const cursor = options.cursor ? decodeCursor(options.cursor) : null;

  const [limits, approvals, page, sessionRows, latestApproval] = await Promise.all([
    getAgentLimits(userId),
    listApprovalsForUser(userId, 'pending'),
    hasuraRequest<{ agent_payments: PaymentRow[] }>(
      `query AgentPaymentsPage($userId: String!, $limit: Int!, $status: String, $cursorAt: timestamptz, $cursorId: uuid) {
         agent_payments(
           where: {
             user_id: { _eq: $userId }
             ${options.status ? 'status: { _eq: $status }' : ''}
             ${cursor ? '_or: [{ created_at: { _lt: $cursorAt } }, { created_at: { _eq: $cursorAt }, id: { _lt: $cursorId } }]' : ''}
           }
           order_by: [{ created_at: desc }, { id: desc }]
           limit: $limit
         ) { ${PAYMENT_FIELDS} }
       }`,
      {
        userId,
        limit: limit + 1,
        status: options.status ?? null,
        cursorAt: cursor?.createdAt ?? null,
        cursorId: cursor?.id ?? null,
      },
    ),
    hasuraRequest<{ agent_payments: PaymentRow[] }>(
      `query AgentSessionPayments($userId: String!) {
         agent_payments(
           where: { user_id: { _eq: $userId } }
           order_by: [{ created_at: desc }, { id: desc }]
           limit: 500
         ) { ${PAYMENT_FIELDS} }
       }`,
      { userId },
    ),
    hasuraRequest<{ agent_approval_requests: { agent_wallet: string | null }[] }>(
      `query LatestAgentWallet($userId: String!) {
         agent_approval_requests(
           where: { user_id: { _eq: $userId }, agent_wallet: { _is_null: false } }
           order_by: { created_at: desc }
           limit: 1
         ) { agent_wallet }
       }`,
      { userId },
    ),
  ]);

  const rows = page.agent_payments;
  const hasMore = rows.length > limit;
  const payments = rows.slice(0, limit).map((row) => ({ ...row, amount: formatAmount(row.amount) }));
  const walletAddress =
    sessionRows.agent_payments.find((row) => row.agent_wallet)?.agent_wallet ??
    latestApproval.agent_approval_requests[0]?.agent_wallet ??
    null;

  return {
    wallet: walletAddress
      ? { address: walletAddress, network: process.env.STELLAR_NETWORK === 'PUBLIC' ? 'stellar:public' : 'stellar:testnet' }
      : null,
    budget: {
      spent: sessionSpent(sessionRows.agent_payments),
      limit: limits.session_budget,
      currency: limits.currency,
      window: 'last_session',
    },
    payments: payments.map(({ agent_wallet: _agentWallet, ...payment }) => payment),
    approvals: approvals.map(toApprovalResponse),
    next_cursor: hasMore ? encodeCursor(rows[limit - 1]) : null,
  };
}
