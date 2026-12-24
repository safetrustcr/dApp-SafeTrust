import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../hasura.js', () => ({ hasuraRequest: vi.fn(), isUniqueViolation: vi.fn(() => false) }));
vi.mock('../agent-limits.js', () => ({ assertDepositWithinLimit: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../pending-actions.js', () => ({ expirePendingActions: vi.fn().mockResolvedValue(undefined) }));

import { hasuraRequest } from '../hasura.js';
import {
  consumeApprovedApproval,
  createApprovalRequest,
  effectiveStatus,
  expireLapsedApprovals,
  finalizeUsedApproval,
  listApprovalsForUser,
  setApprovalPendingAction,
  toApprovalResponse,
  type ApprovalRow,
} from '../agent-approvals.js';
import { expirePendingActions } from '../pending-actions.js';
import { buildAgentEvent } from '../conversation-events.js';

const requestMock = vi.mocked(hasuraRequest);

const row: ApprovalRow = {
  id: '11111111-1111-4111-8111-111111111111',
  tenant_id: 'safetrust',
  user_id: 'guest-1',
  escrow_id: 'escrow-1',
  engagement_id: 'eng-1',
  apartment_id: 'apt-1',
  agent_wallet: 'GAGENT',
  deposit_amount: '45',
  remaining_amount: '105',
  total_amount: '150',
  asset_code: 'USDC',
  status: 'pending',
  pending_action_id: null,
  tx_hash: null,
  expires_at: '2027-01-05T14:45:00Z',
  decided_at: null,
  created_at: '2027-01-05T14:30:00Z',
  apartment: {
    id: 'apt-1',
    name: 'Villa Arenal Vista',
    address: { city: 'La Fortuna', state: 'Alajuela' },
    image_urls: [],
  },
};

beforeEach(() => vi.clearAllMocks());

describe('toApprovalResponse', () => {
  it('matches the backend shape with decimal-string amounts', () => {
    expect(toApprovalResponse(row)).toMatchObject({
      status: 'pending',
      reservation_id: 'eng-1',
      apartment: { name: 'Villa Arenal Vista', location: 'La Fortuna, Alajuela', image_url: null },
      deposit: '45.0000000',
      remaining: '105.0000000',
      total: '150.0000000',
      currency: 'USDC',
    });
  });
});

describe('effectiveStatus', () => {
  it('reads a lapsed pending request as expired', () => {
    expect(effectiveStatus(row, new Date('2027-01-05T14:46:00Z'))).toBe('expired');
    expect(effectiveStatus(row, new Date('2027-01-05T14:40:00Z'))).toBe('pending');
    expect(effectiveStatus({ ...row, status: 'used' }, new Date('2028-01-01T00:00:00Z'))).toBe('used');
  });
});

describe('createApprovalRequest', () => {
  it('copies amounts from the escrow and apartment, never the body', async () => {
    requestMock
      .mockResolvedValueOnce({ agent_approval_requests: [] })
      .mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 0 } })
      .mockResolvedValueOnce({
        escrows: [
          {
            id: 'escrow-1',
            engagement_id: 'eng-1',
            apartment_id: 'apt-1',
            sender_address: 'GGUEST',
            amount: '45',
            status: 'pending_signature',
            apartment: { id: 'apt-1', price: '150' },
          },
        ],
      })
      .mockResolvedValueOnce({ user_wallets: [{ user_id: 'guest-1' }] })
      .mockResolvedValueOnce({ insert_agent_approval_requests_one: row });

    const created = await createApprovalRequest({
      engagementId: 'eng-1',
      agentWallet: 'GAGENT',
      guestUserId: 'guest-1',
      tenantId: 'safetrust',
      now: new Date('2027-01-05T14:30:00Z'),
    });
    expect(created.id).toBe(row.id);
    const insertVars = requestMock.mock.calls[4][1] as { object: Record<string, unknown> };
    expect(insertVars.object).toMatchObject({
      user_id: 'guest-1',
      deposit_amount: '45.0000000',
      remaining_amount: '105.0000000',
      total_amount: '150.0000000',
      expires_at: '2027-01-05T14:45:00.000Z',
    });
  });

  it('404s an unknown reservation', async () => {
    requestMock
      .mockResolvedValueOnce({ agent_approval_requests: [] })
      .mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 0 } })
      .mockResolvedValueOnce({ escrows: [] });
    await expect(
      createApprovalRequest({ engagementId: 'nope', agentWallet: 'GAGENT', guestUserId: 'guest-1', tenantId: 'safetrust' }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('consumeApprovedApproval', () => {
  it('refuses submit without an approved request', async () => {
    requestMock
      .mockResolvedValueOnce({ agent_approval_requests: [] })
      .mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 0 } })
      .mockResolvedValueOnce({ agent_approval_requests: [] });
    await expect(consumeApprovedApproval('eng-1')).rejects.toMatchObject({ status: 403 });
  });

  it('uses an approved request exactly once', async () => {
    const approved = { ...row, status: 'approved' as const };
    requestMock
      .mockResolvedValueOnce({ agent_approval_requests: [] })
      .mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 0 } })
      .mockResolvedValueOnce({ agent_approval_requests: [approved] })
      .mockResolvedValueOnce({
        update_agent_approval_requests: { returning: [{ ...approved, status: 'used' }] },
      });
    await expect(consumeApprovedApproval('eng-1')).resolves.toMatchObject({ status: 'used' });
  });
});

describe('buildAgentEvent', () => {
  it('uses the exact event names and copy from backend#946', () => {
    const ctx = {
      approvalId: row.id,
      engagementId: 'eng-1',
      apartmentId: 'apt-1',
      apartmentName: 'Villa Arenal Vista',
      guestId: 'guest-1',
      amount: '45.0000000',
    };
    expect(buildAgentEvent('agent_booking_created', ctx).body).toContain('waiting for your approval');
    expect(buildAgentEvent('agent_deposit_approved', ctx).body).toBe(
      'Deposit of 45.0000000 USDC approved. It is now in escrow.',
    );
    expect(buildAgentEvent('agent_deposit_declined', ctx).event_key).toBe(
      `agent:${row.id}:agent_deposit_declined`,
    );
  });
});

describe('guest binding on creation', () => {
  it("refuses to create an approval for another guest's booking", async () => {
    requestMock
      .mockResolvedValueOnce({ agent_approval_requests: [] })
      .mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 0 } })
      .mockResolvedValueOnce({
        escrows: [
          {
            id: 'escrow-1',
            engagement_id: 'eng-1',
            apartment_id: 'apt-1',
            sender_address: 'GOTHER',
            amount: '45',
            status: 'pending_signature',
            apartment: { id: 'apt-1', price: '150' },
          },
        ],
      })
      .mockResolvedValueOnce({ user_wallets: [{ user_id: 'guest-2' }] });
    await expect(
      createApprovalRequest({ engagementId: 'eng-1', agentWallet: 'GAGENT', guestUserId: 'guest-1', tenantId: 'safetrust' }),
    ).rejects.toMatchObject({ status: 403, code: 'APPROVAL_FORBIDDEN' });
    // No insert was attempted.
    expect(requestMock.mock.calls.some(([q]) => String(q).includes('insert_agent_approval_requests_one'))).toBe(false);
  });
});

describe('listApprovalsForUser query shape', () => {
  it('declares no $status variable when unfiltered', async () => {
    requestMock.mockResolvedValueOnce({ agent_approval_requests: [] });
    await listApprovalsForUser('guest-1');
    const [query, variables] = requestMock.mock.calls[0];
    expect(String(query)).not.toContain('$status');
    expect(variables).toEqual({ userId: 'guest-1' });
  });

  it('declares and sends $status when filtered', async () => {
    requestMock.mockResolvedValueOnce({ agent_approval_requests: [] });
    await listApprovalsForUser('guest-1', 'pending');
    const [query, variables] = requestMock.mock.calls[0];
    expect(String(query)).toContain('$status: String!');
    expect(variables).toEqual({ userId: 'guest-1', status: 'pending' });
  });
});

describe('expiry and pending-action link', () => {
  it('expires linked built actions in one bulk call with their approvals', async () => {
    requestMock
      .mockResolvedValueOnce({
        agent_approval_requests: [
          { id: row.id, pending_action_id: 'pending-1' },
          { id: 'other', pending_action_id: 'pending-2' },
          { id: 'unlinked', pending_action_id: null },
        ],
      })
      .mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 3 } });
    await expect(expireLapsedApprovals(new Date('2027-01-05T15:00:00Z'))).resolves.toBe(3);
    expect(expirePendingActions).toHaveBeenCalledTimes(1);
    expect(expirePendingActions).toHaveBeenCalledWith(['pending-1', 'pending-2']);
  });

  it('refuses the pending-action link once the approval is not approved/unexpired', async () => {
    requestMock.mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 0 } });
    await expect(setApprovalPendingAction(row.id, 'pending-1')).resolves.toBe(false);
    expect(String(requestMock.mock.calls[0][0])).toContain('expires_at: { _gt: $now }');
  });
});

describe('finalizeUsedApproval', () => {
  it('finalizes an approval that expired while submission was in flight', async () => {
    requestMock.mockResolvedValueOnce({
      update_agent_approval_requests: { returning: [{ ...row, status: 'used', tx_hash: 'hash-1' }] },
    });
    await expect(finalizeUsedApproval(row.id, 'hash-1')).resolves.toMatchObject({
      approval: { status: 'used' },
      transitioned: true,
    });
    expect(requestMock.mock.calls[0][1]).toMatchObject({ from: ['approved', 'expired'] });
  });

  it('returns null instead of fabricating used for a declined approval', async () => {
    requestMock
      .mockResolvedValueOnce({ update_agent_approval_requests: { returning: [] } })
      .mockResolvedValueOnce({ agent_approval_requests: [{ ...row, status: 'declined' }] });
    await expect(finalizeUsedApproval(row.id, 'hash-1')).resolves.toBeNull();
  });

  it('reports a same-hash replay as not owning the transition', async () => {
    // A concurrent recovery already moved the approval to used with this
    // hash: the replay succeeds but must not claim the transition (and so
    // must not re-notify).
    requestMock
      .mockResolvedValueOnce({ update_agent_approval_requests: { returning: [] } })
      .mockResolvedValueOnce({
        agent_approval_requests: [{ ...row, status: 'used', tx_hash: 'hash-1' }],
      });
    await expect(finalizeUsedApproval(row.id, 'hash-1')).resolves.toMatchObject({
      approval: { status: 'used', tx_hash: 'hash-1' },
      transitioned: false,
    });
  });
});
