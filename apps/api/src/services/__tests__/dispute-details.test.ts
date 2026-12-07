import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../hasura.js', () => ({ hasuraRequest: vi.fn() }));
vi.mock('../trustlesswork.js', () => ({ trustlessWorkRequest: vi.fn() }));

import { hasuraRequest } from '../hasura.js';
import { trustlessWorkRequest } from '../trustlesswork.js';
import { getOnChainBalance, getOpenedDispute } from '../dispute-details.js';

describe('dispute details', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('reads the balance of the matching contract from the ledger lookup', async () => {
    vi.mocked(trustlessWorkRequest).mockResolvedValueOnce([
      { contractId: 'C_OTHER', balance: 5 },
      { contractId: 'C1', balance: 99.5 },
    ]);
    await expect(getOnChainBalance('C1')).resolves.toBe(99.5);
    const [path, options] = vi.mocked(trustlessWorkRequest).mock.calls[0];
    expect(path).toBe('/helper/get-escrow-by-contract-ids?contractIds%5B%5D=C1&validateOnChain=true');
    expect(options).toEqual({ method: 'GET' });
  });

  it('returns null when the balance is missing or Trustless Work fails', async () => {
    vi.mocked(trustlessWorkRequest).mockResolvedValueOnce([{ contractId: 'C1' }]);
    await expect(getOnChainBalance('C1')).resolves.toBeNull();
    vi.mocked(trustlessWorkRequest).mockRejectedValueOnce(new Error('429'));
    await expect(getOnChainBalance('C1')).resolves.toBeNull();
  });

  it('returns the statement of the latest submitted dispute', async () => {
    vi.mocked(hasuraRequest).mockResolvedValueOnce({
      escrow_pending_actions: [{
        signer_address: 'GGUEST',
        submitted_at: '2026-12-01T00:00:00Z',
        payload: {
          disputeRecord: { statement: { reason: 'No hot water', evidence: [{ uri: 'https://x.test/a.jpg' }] } },
          disputeRecordHash: 'abc',
        },
      }],
    });
    await expect(getOpenedDispute('eng-1')).resolves.toEqual({
      reason: 'No hot water',
      evidence: [{ uri: 'https://x.test/a.jpg' }],
      openedBy: 'GGUEST',
      openedAt: '2026-12-01T00:00:00Z',
      recordHash: 'abc',
    });
    const [query] = vi.mocked(hasuraRequest).mock.calls[0];
    expect(query).toContain('status: { _in: ["submitted", "confirmed"] }');
  });

  it('returns null when no dispute was submitted, and no reason when none was given', async () => {
    vi.mocked(hasuraRequest).mockResolvedValueOnce({ escrow_pending_actions: [] });
    await expect(getOpenedDispute('eng-1')).resolves.toBeNull();
    vi.mocked(hasuraRequest).mockResolvedValueOnce({
      escrow_pending_actions: [{ signer_address: 'GHOST', submitted_at: null, payload: { signer: 'GHOST' } }],
    });
    await expect(getOpenedDispute('eng-1')).resolves.toMatchObject({ reason: null, evidence: [], openedBy: 'GHOST' });
  });
});
