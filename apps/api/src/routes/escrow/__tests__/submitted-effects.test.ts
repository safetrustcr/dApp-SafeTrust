import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/hasura.js', () => ({ hasuraRequest: vi.fn() }));
vi.mock('../../../services/hotel-reservation-escrow.js', () => ({
  confirmPaidReservation: vi.fn(),
  syncHotelEscrowTransaction: vi.fn(),
}));
vi.mock('../../../services/pending-actions.js', () => ({ setPendingContractId: vi.fn() }));
vi.mock('../../../services/escrow-db.js', () => ({
  dbApproveMilestone: vi.fn(),
  dbDisputeEscrow: vi.fn(),
  dbFundEscrow: vi.fn(),
  dbInitializeEscrow: vi.fn(),
  dbMarkMilestoneCompleted: vi.fn(),
  dbReleaseFunds: vi.fn(),
  dbResolveDispute: vi.fn(),
}));

import { hasuraRequest } from '../../../services/hasura.js';
import {
  confirmPaidReservation,
  syncHotelEscrowTransaction,
} from '../../../services/hotel-reservation-escrow.js';
import { dbFundEscrow } from '../../../services/escrow-db.js';
import { applySubmittedAction } from '../submitted-effects.js';

function pendingRow(action: string) {
  return {
    id: 'pa-1',
    engagement_id: 'hotel:reservation-1',
    contract_id: 'CCONTRACT',
    action,
    tx_hash: 'a'.repeat(64),
    unsigned_xdr: 'x',
    built_for_uid: 'uid-guest',
    signer_address: 'GUEST',
    payload: { amount: 45 },
    status: 'submitted',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    submitted_at: null,
    confirmed_at: null,
  } as never;
}

describe('applySubmittedAction funding replay', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(['fund', 'agent_deposit'])(
    'preserves a later disputed status in the hotel projection on %s replay',
    async (action) => {
      vi.mocked(hasuraRequest).mockResolvedValue({ escrows: [{ status: 'disputed' }] } as never);

      await applySubmittedAction(pendingRow(action), {
        txHash: 'a'.repeat(64),
        contractId: 'CCONTRACT',
        twResult: null,
      });

      expect(dbFundEscrow).not.toHaveBeenCalled();
      expect(confirmPaidReservation).toHaveBeenCalledWith('hotel:reservation-1');
      expect(syncHotelEscrowTransaction).toHaveBeenCalledWith(
        'reservation-1',
        'CCONTRACT',
        'GUEST',
        'disputed',
      );
    },
  );

  it('syncs funded for an ordinary partially applied funding', async () => {
    vi.mocked(hasuraRequest).mockResolvedValue({ escrows: [{ status: 'funded' }] } as never);

    await applySubmittedAction(pendingRow('agent_deposit'), {
      txHash: 'a'.repeat(64),
      contractId: 'CCONTRACT',
      twResult: null,
    });

    expect(dbFundEscrow).not.toHaveBeenCalled();
    expect(syncHotelEscrowTransaction).toHaveBeenCalledWith(
      'reservation-1',
      'CCONTRACT',
      'GUEST',
      'funded',
    );
  });

  it('funds and syncs funded when funding had not landed yet', async () => {
    vi.mocked(hasuraRequest).mockResolvedValue({ escrows: [{ status: 'created' }] } as never);

    await applySubmittedAction(pendingRow('fund'), {
      txHash: 'a'.repeat(64),
      contractId: 'CCONTRACT',
      twResult: null,
    });

    expect(dbFundEscrow).toHaveBeenCalledTimes(1);
    expect(syncHotelEscrowTransaction).toHaveBeenCalledWith(
      'reservation-1',
      'CCONTRACT',
      'GUEST',
      'funded',
    );
  });
});
