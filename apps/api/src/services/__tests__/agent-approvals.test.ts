import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../hasura.js', () => ({ hasuraRequest: vi.fn(), isUniqueViolation: vi.fn(() => false) }));
vi.mock('../agent-limits.js', () => ({ assertDepositWithinLimit: vi.fn().mockResolvedValue(undefined) }));

import { hasuraRequest } from '../hasura.js';
import {
  consumeApprovedApproval,
  createApprovalRequest,
  effectiveStatus,
  toApprovalResponse,
  type ApprovalRow,
} from '../agent-approvals.js';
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
      tenantId: 'safetrust',
      now: new Date('2027-01-05T14:30:00Z'),
    });
    expect(created.id).toBe(row.id);
    const insertVars = requestMock.mock.calls[3][1] as { object: Record<string, unknown> };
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
      .mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 0 } })
      .mockResolvedValueOnce({ escrows: [] });
    await expect(
      createApprovalRequest({ engagementId: 'nope', agentWallet: 'GAGENT', tenantId: 'safetrust' }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('consumeApprovedApproval', () => {
  it('refuses submit without an approved request', async () => {
    requestMock
      .mockResolvedValueOnce({ update_agent_approval_requests: { affected_rows: 0 } })
      .mockResolvedValueOnce({ agent_approval_requests: [] });
    await expect(consumeApprovedApproval('eng-1')).rejects.toMatchObject({ status: 403 });
  });

  it('uses an approved request exactly once', async () => {
    const approved = { ...row, status: 'approved' as const };
    requestMock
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
