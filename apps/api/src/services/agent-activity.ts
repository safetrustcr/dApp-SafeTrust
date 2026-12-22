/**
 * Agent activity feed (#652, port of backend-SafeTrust#945): wallet, budget,
 * paid calls and open approvals in one read for the guest's agent screen.
 *
 * Session rule (documented in docs/agent/README.md): the latest session is
 * the run of payments ending at the newest one with no gap over 2 hours;
 * budget.spent totals its non-failed payments.
 */
import { Networks } from '@stellar/stellar-sdk';
import { NETWORK_PASSPHRASE } from '../lib/stellar-xdr.js';
import { formatAmount, toStroops } from './agent-money.js';
import { getAgentLimits } from './agent-limits.js';
import {
  effectiveStatus,
  expireLapsedApprovals,
  listApprovalsForUser,
  toApprovalResponse,
  type ApprovalResponse,
} from './agent-approvals.js';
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


/** CAIP-2 style network id from the API's one network setting (the passphrase). */
export function stellarNetworkId(passphrase: string = NETWORK_PASSPHRASE): string {
  return passphrase === Networks.PUBLIC ? 'stellar:pubnet' : 'stellar:testnet';
}

const SESSION_BATCH = 500;

/**
 * Every payment in the latest session, paging past the batch size until the
 * 2-hour gap (or the end of the ledger) is found — a session is not capped
 * at one batch, so neither is the spend total.
 */
async function fetchSessionPayments(userId: string): Promise<PaymentRow[]> {
  const rows: PaymentRow[] = [];
  let cursor: { createdAt: string; id: string } | null = null;
  for (;;) {
    // Declare cursor variables only when the filter uses them: Hasura
    // rejects operations with unused variable declarations.
    const data: { agent_payments: PaymentRow[] } = await hasuraRequest(
      cursor
        ? `query AgentSessionPayments($userId: String!, $limit: Int!, $cursorAt: timestamptz!, $cursorId: uuid!) {
             agent_payments(
               where: {
                 user_id: { _eq: $userId }
                 _or: [{ created_at: { _lt: $cursorAt } }, { created_at: { _eq: $cursorAt }, id: { _lt: $cursorId } }]
               }
               order_by: [{ created_at: desc }, { id: desc }]
               limit: $limit
             ) { ${PAYMENT_FIELDS} }
           }`
        : `query AgentSessionPayments($userId: String!, $limit: Int!) {
             agent_payments(
               where: { user_id: { _eq: $userId } }
               order_by: [{ created_at: desc }, { id: desc }]
               limit: $limit
             ) { ${PAYMENT_FIELDS} }
           }`,
      cursor
        ? { userId, limit: SESSION_BATCH, cursorAt: cursor.createdAt, cursorId: cursor.id }
        : { userId, limit: SESSION_BATCH },
    );
    const batch: PaymentRow[] = data.agent_payments;
    rows.push(...batch);
    if (batch.length < SESSION_BATCH) return rows;
    // Stop once the session boundary is inside what we already have.
    let previous: number | null = null;
    for (const row of rows) {
      const at = new Date(row.created_at).getTime();
      if (previous !== null && previous - at > SESSION_GAP_MS) return rows;
      previous = at;
    }
    const last: PaymentRow = batch[batch.length - 1];
    cursor = { createdAt: last.created_at, id: last.id };
  }
}

export async function getAgentActivity(
  userId: string,
  options: { limit?: number; cursor?: string; status?: string } = {},
): Promise<AgentActivity> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const cursor = options.cursor ? decodeCursor(options.cursor) : null;

  // Expire lapsed requests first so activity never presents one as pending.
  await expireLapsedApprovals();

  // Build the page query's variable declarations with their filter clauses:
  // Hasura rejects operations that declare variables they do not use, so the
  // unfiltered first page must not declare $status/$cursorAt/$cursorId.
  const pageDeclarations = [
    '$userId: String!',
    '$limit: Int!',
    ...(options.status ? ['$status: String!'] : []),
    ...(cursor ? ['$cursorAt: timestamptz!', '$cursorId: uuid!'] : []),
  ].join(', ');
  const pageVariables: Record<string, unknown> = { userId, limit: limit + 1 };
  if (options.status) pageVariables.status = options.status;
  if (cursor) {
    pageVariables.cursorAt = cursor.createdAt;
    pageVariables.cursorId = cursor.id;
  }

  const [limits, approvals, page, sessionPayments, latestApproval] = await Promise.all([
    getAgentLimits(userId),
    listApprovalsForUser(userId, 'pending'),
    hasuraRequest<{ agent_payments: PaymentRow[] }>(
      `query AgentPaymentsPage(${pageDeclarations}) {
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
      pageVariables,
    ),
    fetchSessionPayments(userId),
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
    sessionPayments.find((row) => row.agent_wallet)?.agent_wallet ??
    latestApproval.agent_approval_requests[0]?.agent_wallet ??
    null;

  return {
    wallet: walletAddress
      ? { address: walletAddress, network: stellarNetworkId() }
      : null,
    budget: {
      spent: sessionSpent(sessionPayments),
      limit: limits.session_budget,
      currency: limits.currency,
      window: 'last_session',
    },
    payments: payments.map(({ agent_wallet: _agentWallet, ...payment }) => payment),
    approvals: approvals.map((row) => ({ ...toApprovalResponse(row), status: effectiveStatus(row) })),
    next_cursor: hasMore ? encodeCursor(rows[limit - 1]) : null,
  };
}
