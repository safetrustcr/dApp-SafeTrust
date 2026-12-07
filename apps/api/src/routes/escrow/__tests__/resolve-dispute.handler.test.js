import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../build-escrow-action.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildEscrowAction: vi.fn() };
});
vi.mock('../../../services/dispute-details.js', () => ({ getOnChainBalance: vi.fn() }));

import { buildEscrowAction } from '../build-escrow-action.js';
import { getOnChainBalance } from '../../../services/dispute-details.js';
import { parseShares, resolveDisputeHandler } from '../resolve-dispute.handler.js';
import { mockNext, mockReq, mockRes } from './helpers.js';

const roles = { approver: 'GGUEST', serviceProvider: 'GHOST', releaseSigner: 'GGUEST', disputeResolver: 'GPLATFORM' };
const authedReq = (body) => ({ ...mockReq(body), user: { uid: 'admin-uid' } });

describe('parseShares', () => {
  it('accepts a split that adds up exactly in stroops, even where floats do not', () => {
    expect(parseShares([{ role: 'approver', amount: 0.1 }, { role: 'serviceProvider', amount: 0.2 }], 0.3)).toEqual([
      { role: 'approver', amount: 0.1 },
      { role: 'serviceProvider', amount: 0.2 },
    ]);
    expect(parseShares([{ role: 'approver', amount: 1.0000001 }, { role: 'serviceProvider', amount: 0.9999999 }], 2)).toHaveLength(2);
  });

  it('rejects a split one stroop short of the total', () => {
    expect(() => parseShares([{ role: 'approver', amount: 1 }, { role: 'serviceProvider', amount: 0.9999999 }], 2))
      .toThrow(expect.objectContaining({ code: 'DISTRIBUTION_MISMATCH' }));
  });

  it.each([
    [[{ address: 'GGUEST', amount: 1 }]],
    [[{ role: 'approver', amount: 0 }]],
    [[{ role: 'approver', amount: 1.00000001 }]],
    [[]],
  ])('rejects malformed distributions %j', (distributions) => {
    expect(() => parseShares(distributions, 1)).toThrow(expect.objectContaining({ code: 'INVALID_DISTRIBUTIONS' }));
  });
});

describe('resolveDisputeHandler', () => {
  beforeEach(() => vi.clearAllMocks());

  const buildWith = async (distributions) => {
    vi.mocked(buildEscrowAction).mockResolvedValueOnce({ unsignedXdr: 'XDR' });
    await resolveDisputeHandler(authedReq({ engagementId: 'eng-1', distributions }), mockRes(), mockNext());
    const [options] = vi.mocked(buildEscrowAction).mock.calls[0];
    return options.request({ signer: 'GPLATFORM', escrow: { contract_id: 'C1', amount: 100 }, roles });
  };

  it('checks the split against the on-chain balance and maps roles to addresses', async () => {
    vi.mocked(getOnChainBalance).mockResolvedValueOnce(99.5);
    const built = await buildWith([{ role: 'approver', amount: 49.75 }, { role: 'serviceProvider', amount: 49.75 }]);

    expect(getOnChainBalance).toHaveBeenCalledWith('C1');
    expect(built.body).toEqual({
      contractId: 'C1',
      disputeResolver: 'GPLATFORM',
      distributions: [
        { address: 'GGUEST', amount: 49.75 },
        { address: 'GHOST', amount: 49.75 },
      ],
    });
  });

  it('rejects a split of the stored amount when the contract holds a different balance', async () => {
    vi.mocked(getOnChainBalance).mockResolvedValueOnce(99.5);
    await expect(buildWith([{ role: 'approver', amount: 50 }, { role: 'serviceProvider', amount: 50 }]))
      .rejects.toMatchObject({ code: 'DISTRIBUTION_MISMATCH' });
  });

  it('falls back to the stored amount when the balance cannot be read', async () => {
    vi.mocked(getOnChainBalance).mockResolvedValueOnce(null);
    const built = await buildWith([{ role: 'approver', amount: 60 }, { role: 'serviceProvider', amount: 40 }]);
    expect(built.body.distributions).toHaveLength(2);
  });
});
