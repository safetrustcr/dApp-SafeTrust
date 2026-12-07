import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/escrow-authz.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, assertEscrowParticipant: vi.fn() };
});
vi.mock('../../../services/dispute-details.js', () => ({
  getOpenedDispute: vi.fn(),
  getOnChainBalance: vi.fn(),
}));

import { assertEscrowParticipant, EscrowAccessError } from '../../../services/escrow-authz.js';
import { getOnChainBalance, getOpenedDispute } from '../../../services/dispute-details.js';
import { disputeDetailsHandler } from '../dispute-details.handler.js';
import { mockNext, mockRes } from './helpers.js';

const req = (query, uid = 'guest-uid') => ({ query, body: {}, user: uid ? { uid } : undefined });
const dispute = { reason: 'Property not as described', evidence: [], openedBy: 'GGUEST', openedAt: '2026-12-01T00:00:00Z', recordHash: 'h' };

describe('disputeDetailsHandler', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the stored reason and the on-chain balance of a disputed escrow', async () => {
    vi.mocked(assertEscrowParticipant).mockResolvedValueOnce({ engagement_id: 'eng-1', contract_id: 'C1', amount: '100', status: 'disputed' });
    vi.mocked(getOpenedDispute).mockResolvedValueOnce(dispute);
    vi.mocked(getOnChainBalance).mockResolvedValueOnce(100);

    const res = mockRes();
    const next = mockNext();
    await disputeDetailsHandler(req({ engagementId: 'eng-1' }), res, next);
    if (next.error) throw next.error;

    expect(assertEscrowParticipant).toHaveBeenCalledWith('guest-uid', 'eng-1');
    expect(res._body).toEqual({ engagementId: 'eng-1', status: 'disputed', amount: 100, onChainBalance: 100, dispute });
  });

  it('does not ask Trustless Work for the balance unless the escrow is disputed', async () => {
    vi.mocked(assertEscrowParticipant).mockResolvedValueOnce({ engagement_id: 'eng-1', contract_id: 'C1', amount: 100, status: 'resolved' });
    vi.mocked(getOpenedDispute).mockResolvedValueOnce(dispute);

    const res = mockRes();
    await disputeDetailsHandler(req({ engagementId: 'eng-1' }), res, mockNext());
    expect(getOnChainBalance).not.toHaveBeenCalled();
    expect(res._body.onChainBalance).toBeNull();
  });

  it('refuses someone who is not a party to the escrow', async () => {
    vi.mocked(assertEscrowParticipant).mockRejectedValueOnce(new EscrowAccessError(403, 'NOT_A_PARTICIPANT', 'no'));
    const next = mockNext();
    await disputeDetailsHandler(req({ engagementId: 'eng-1' }), mockRes(), next);
    expect(next.error).toMatchObject({ status: 403, code: 'NOT_A_PARTICIPANT' });
    expect(getOpenedDispute).not.toHaveBeenCalled();
  });

  it('requires sign-in and an engagementId', async () => {
    const unauth = mockNext();
    await disputeDetailsHandler(req({ engagementId: 'eng-1' }, null), mockRes(), unauth);
    expect(unauth.error).toMatchObject({ status: 401 });

    const missing = mockNext();
    await disputeDetailsHandler(req({}), mockRes(), missing);
    expect(missing.error).toMatchObject({ status: 400, code: 'INVALID_ENGAGEMENT_ID' });
  });
});
