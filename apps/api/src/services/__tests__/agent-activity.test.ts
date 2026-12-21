import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../hasura.js', () => ({ hasuraRequest: vi.fn() }));
vi.mock('../agent-limits.js', () => ({
  getAgentLimits: vi.fn().mockResolvedValue({
    max_per_call: '0.1000000',
    session_budget: '0.1500000',
    max_deposit: '200.0000000',
    currency: 'USDC',
    updated_at: null,
  }),
}));
vi.mock('../agent-approvals.js', () => ({
  effectiveStatus: (row: { status: string; expires_at: string }) =>
    row.status === 'pending' && new Date(row.expires_at) <= new Date() ? 'expired' : row.status,
  expireLapsedApprovals: vi.fn().mockResolvedValue(0),
  listApprovalsForUser: vi.fn().mockResolvedValue([]),
  toApprovalResponse: (row: Record<string, unknown>) => ({ id: row.id, status: row.status }),
}));

import { Networks } from '@stellar/stellar-sdk';
import { hasuraRequest } from '../hasura.js';
import { listApprovalsForUser } from '../agent-approvals.js';
import {
  decodeCursor,
  encodeCursor,
  getAgentActivity,
  sessionSpent,
  stellarNetworkId,
} from '../agent-activity.js';

const requestMock = vi.mocked(hasuraRequest);

beforeEach(() => vi.clearAllMocks());

describe('sessionSpent', () => {
  const row = (amount: string, status: string, created_at: string) => ({ amount, status, created_at });

  it('totals non-failed payments in the latest session (2-hour gap rule)', () => {
    const rows = [
      row('0.01', 'settled', '2026-12-19T12:00:00Z'),
      row('0.10', 'settled', '2026-12-19T11:30:00Z'),
      row('0.01', 'failed', '2026-12-19T11:00:00Z'),
      // Older session: gap over 2 hours from the previous payment.
      row('0.05', 'settled', '2026-12-19T08:00:00Z'),
    ];
    expect(sessionSpent(rows)).toBe('0.1100000');
  });

  it('is zero with no payments', () => {
    expect(sessionSpent([])).toBe('0.0000000');
  });
});

describe('activity cursor', () => {
  it('round-trips and rejects junk', () => {
    const cursor = encodeCursor({ created_at: '2026-12-19T12:00:00Z', id: 'abc' });
    expect(decodeCursor(cursor)).toEqual({ createdAt: '2026-12-19T12:00:00Z', id: 'abc' });
    expect(decodeCursor('not-a-cursor')).toBeNull();
  });
});

describe('stellarNetworkId', () => {
  it('derives the network from the passphrase, not STELLAR_NETWORK', () => {
    expect(stellarNetworkId(Networks.PUBLIC)).toBe('stellar:pubnet');
    expect(stellarNetworkId(Networks.TESTNET)).toBe('stellar:testnet');
  });
});

function paymentRow(i: number, minutesAgo: number) {
  return {
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    kind: 'service',
    protocol: 'x402',
    amount: '0.0001000',
    status: 'settled',
    tx_hash: null,
    apartment_name: null,
    reservation_id: null,
    agent_wallet: 'GAGENT',
    created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  };
}

function mockActivityHasura(sessionBatches: unknown[][]) {
  let sessionCall = 0;
  requestMock.mockImplementation(async (query: string) => {
    if (query.includes('AgentPaymentsPage')) return { agent_payments: [] };
    if (query.includes('AgentSessionPayments')) {
      return { agent_payments: sessionBatches[sessionCall++] ?? [] };
    }
    if (query.includes('LatestAgentWallet')) return { agent_approval_requests: [] };
    throw new Error(`unexpected query: ${query}`);
  });
}

describe('getAgentActivity query shape', () => {
  it('declares no unused variables on the unfiltered first page', async () => {
    mockActivityHasura([[]]);
    await getAgentActivity('guest-1');
    const pageCall = requestMock.mock.calls.find(([q]) => String(q).includes('AgentPaymentsPage'));
    expect(String(pageCall?.[0])).not.toContain('$status');
    expect(String(pageCall?.[0])).not.toContain('$cursor');
    expect(pageCall?.[1]).toEqual({ userId: 'guest-1', limit: 51 });
  });

  it('declares only $status for a status-only request', async () => {
    mockActivityHasura([[]]);
    await getAgentActivity('guest-1', { status: 'settled' });
    const pageCall = requestMock.mock.calls.find(([q]) => String(q).includes('AgentPaymentsPage'));
    expect(String(pageCall?.[0])).toContain('$status: String!');
    expect(String(pageCall?.[0])).not.toContain('$cursor');
    expect(pageCall?.[1]).toEqual({ userId: 'guest-1', limit: 51, status: 'settled' });
  });

  it('declares only cursor variables for a cursor-only request', async () => {
    mockActivityHasura([[]]);
    const cursor = encodeCursor({ created_at: '2026-12-19T12:00:00.000Z', id: 'pay-1' });
    await getAgentActivity('guest-1', { cursor });
    const pageCall = requestMock.mock.calls.find(([q]) => String(q).includes('AgentPaymentsPage'));
    expect(String(pageCall?.[0])).toContain('$cursorAt: timestamptz!');
    expect(String(pageCall?.[0])).not.toContain('$status');
    expect(pageCall?.[1]).toMatchObject({ cursorAt: '2026-12-19T12:00:00.000Z', cursorId: 'pay-1' });
  });

  it('reads the complete session past one 500-payment batch', async () => {
    const first = Array.from({ length: 500 }, (_, i) => paymentRow(i, i));
    const second = [paymentRow(500, 500)];
    mockActivityHasura([first, second]);
    const activity = await getAgentActivity('guest-1');
    expect(activity.budget.spent).toBe('0.0501000');
  });

  it('does not present a lapsed approval as pending', async () => {
    mockActivityHasura([[]]);
    vi.mocked(listApprovalsForUser).mockResolvedValueOnce([
      { id: 'a1', status: 'pending', expires_at: new Date(Date.now() - 1000).toISOString() },
    ] as never);
    const activity = await getAgentActivity('guest-1');
    expect(activity.approvals).toEqual([{ id: 'a1', status: 'expired' }]);
  });
});
