import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ hasura: vi.fn(), findUser: vi.fn(), wallets: vi.fn(), sync: vi.fn() }));
vi.mock('../../../services/hasura.js', () => ({ hasuraRequest: mocks.hasura, HasuraRequestError: class extends Error {} }));
vi.mock('../../../services/hotels-db.js', () => ({ findHotelUserByFirebaseUid: mocks.findUser, isPlatformAdmin: async () => false }));
vi.mock('../../../services/hotel-reservation-escrow.js', () => ({ getHotelUserWallets: mocks.wallets }));
vi.mock('../../../services/hotel-provisioning.js', () => ({ syncHotelAccount: mocks.sync }));

import { createReservationHandler } from '../create-reservation.handler.js';

const WALLET = `G${'A'.repeat(55)}`;
async function book(body: object = {}) {
  const res: any = { locals: {}, status(code: number) { this.code = code; return this; }, json(value: unknown) { this.body = value; return this; } };
  await createReservationHandler({
    user: { uid: 'uid', email: 'a@b.co', role: 'guest' },
    body: { roomId: 'room', checkIn: '2026-12-10', checkOut: '2026-12-12', guests: 2, walletAddress: WALLET, ...body },
  } as never, res);
  return res;
}

beforeEach(() => {
  vi.resetAllMocks();
  // 02:00 UTC on the 11th is still 20:00 on the 10th in Costa Rica.
  vi.useFakeTimers({ now: new Date('2026-12-11T02:00:00Z'), toFake: ['Date'] });
  mocks.findUser.mockResolvedValue({ id: 'guest', role: 'GUEST' });
  mocks.sync.mockResolvedValue(null);
  mocks.wallets.mockResolvedValue([WALLET]);
  mocks.hasura.mockImplementation(async (query: string) => query.includes('rooms_by_pk')
    ? { rooms_by_pk: { room_id: 'room', capacity: 2, price_night: '80', is_available: true, hotel: { owner_user_id: 'owner' } } }
    : { insert_reservations_one: { id: 'r' } });
});
afterEach(() => { vi.useRealTimers(); });

describe('createReservationHandler', () => {
  it('records which account booked', async () => {
    expect((await book()).code).toBe(201);
    expect(mocks.hasura.mock.calls.at(-1)?.[1].object).toMatchObject({ guest_user_id: 'guest', wallet_address: WALLET });
  });

  it('accepts today in Costa Rica and refuses yesterday', async () => {
    expect((await book({ checkIn: '2026-12-10' })).code).toBe(201);
    expect((await book({ checkIn: '2026-12-09' })).code).toBe(400);
  });

  it("refuses a wallet that is not the caller's", async () => {
    const res = await book({ walletAddress: `G${'B'.repeat(55)}` });
    expect(res).toMatchObject({ code: 403, body: { error: 'WALLET_NOT_REGISTERED' } });
    expect(mocks.hasura).toHaveBeenCalledOnce();
  });

  it('repairs an account whose sign-in sync was missed', async () => {
    mocks.findUser.mockResolvedValue(null);
    mocks.sync.mockResolvedValue({ id: 'repaired', role: 'GUEST' });
    expect((await book()).code).toBe(201);
    expect(mocks.hasura.mock.calls.at(-1)?.[1].object.guest_user_id).toBe('repaired');
  });

  it('refuses when the account cannot be repaired', async () => {
    mocks.findUser.mockResolvedValue(null);
    mocks.sync.mockRejectedValue(new Error('conflict'));
    expect((await book()).code).toBe(403);
  });
});
