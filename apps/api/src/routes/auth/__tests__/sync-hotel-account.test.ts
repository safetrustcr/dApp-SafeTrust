import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/hotel-provisioning.js', () => ({ syncHotelAccount: vi.fn() }));

import { syncHotelAccount } from '../../../services/hotel-provisioning.js';
import { syncHotelAccountHandler } from '../sync-hotel-account.route.js';

const call = async (user: Record<string, unknown>) => {
  const json = vi.fn();
  const next = vi.fn();
  await syncHotelAccountHandler({ user } as never, { json } as never, next);
  return { json, next };
};

describe('POST /api/auth/sync-hotel-account', () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it('returns the hotel role', async () => {
    vi.mocked(syncHotelAccount).mockResolvedValue({ role: 'MANAGER' } as never);
    const { json } = await call({ uid: 'u', email: 'a@b.co' });
    expect(json).toHaveBeenCalledWith({ role: 'MANAGER' });
    expect(syncHotelAccount).toHaveBeenCalledWith({ firebaseUid: 'u', email: 'a@b.co', emailVerified: false });
  });

  it('skips wallet-only accounts, which have no email', async () => {
    expect((await call({ uid: 'u' })).json).toHaveBeenCalledWith({ role: null });
    expect(syncHotelAccount).not.toHaveBeenCalled();
  });

  it('reports a conflict instead of a server error', async () => {
    vi.mocked(syncHotelAccount).mockRejectedValue(Object.assign(new Error('Taken'), { status: 409, code: 'HOTEL_WALLET_ALREADY_LINKED' }));
    expect((await call({ uid: 'u', email: 'a@b.co' })).next).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }));
  });
});
