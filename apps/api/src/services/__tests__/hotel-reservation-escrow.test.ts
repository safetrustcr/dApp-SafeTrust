import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../hasura.js', () => ({ hasuraRequest: vi.fn() }));
import { hasuraRequest } from '../hasura.js';
import { confirmPaidReservation, getHotelReservationEscrowTerms, holdRoomForSubmission, hotelBookingView, syncHotelEscrowTransaction, type HotelReservation } from '../hotel-reservation-escrow.js';

const ID = '550e8400-e29b-41d4-a716-446655440001';
const GUEST = `G${'A'.repeat(55)}`;
const HOST = `G${'B'.repeat(55)}`;
let reservation: HotelReservation;
let wallets: string[];
beforeEach(() => {
  wallets = [GUEST];
  reservation = { id: ID, wallet_address: GUEST, reservation_status: 'PENDING', total_amount: '240.00', check_in: '2026-11-01T15:00:00Z', check_out: '2026-11-03T11:00:00Z', hold_expires_at: null, room: { room_id: ID, room_number: '201', room_images: [{ image_url: '/room.jpg' }], hotel: { id: ID, name: 'Hotel', address: 'San José', description: 'A room', owner: { firebase_uid: 'host', first_name: 'Owner', last_name: null, email: 'owner@example.com', wallets: [{ wallet_address: HOST }] } } } };
  vi.mocked(hasuraRequest).mockImplementation(async (query) => {
    if (query.includes('HotelCallerWallets')) return { users_wallets: wallets.map((wallet_address) => ({ wallet_address })) } as never;
    return { reservations_by_pk: reservation } as never;
  });
});
describe('hotel reservation escrow resolver', () => {
  it('uses saved terms and a stable reservation engagement', async () => {
    const terms = await getHotelReservationEscrowTerms(ID, 'guest', GUEST);
    expect(terms).toMatchObject({ amount: 240, receiverAddress: HOST, senderAddress: GUEST, engagementId: `hotel:${ID}` });
    expect(hotelBookingView(reservation, terms.amount, HOST)).toMatchObject({ name: 'Hotel · Room 201', image_urls: ['/room.jpg'], warranty_deposit: 240 });
  });
  it('rejects another guest and mismatched signing wallets', async () => {
    wallets = [HOST];
    await expect(getHotelReservationEscrowTerms(ID, 'stranger', HOST)).rejects.toMatchObject({ status: 403 });
    wallets = [GUEST, HOST];
    await expect(getHotelReservationEscrowTerms(ID, 'guest', HOST)).rejects.toMatchObject({ code: 'RESERVATION_NOT_YOURS' });
  });
  it.each(['CANCELLED', 'COMPLETED', 'CHECKED_OUT'])('rejects %s reservations', async (status) => {
    reservation.reservation_status = status;
    await expect(getHotelReservationEscrowTerms(ID, 'guest', GUEST)).rejects.toMatchObject({ code: 'RESERVATION_NOT_PAYABLE' });
  });
  it.each([null, 0, -1, 'not-a-price'])('rejects invalid saved total %s', async (amount) => {
    reservation.total_amount = amount;
    await expect(getHotelReservationEscrowTerms(ID, 'guest')).rejects.toMatchObject({ code: 'RESERVATION_AMOUNT_INVALID' });
  });
  it('rejects a hotel owner paying their own hotel', async () => {
    await expect(getHotelReservationEscrowTerms(ID, 'host', GUEST)).rejects.toMatchObject({ code: 'SELF_ESCROW_NOT_ALLOWED' });
  });
  it('requires valid stay dates and an owner Stellar wallet', async () => {
    reservation.check_out = reservation.check_in;
    await expect(getHotelReservationEscrowTerms(ID, 'guest')).rejects.toMatchObject({ code: 'RESERVATION_DATES_INVALID' });
    reservation.check_out = '2026-11-03T11:00:00Z';
    reservation.room!.hotel.owner.wallets = [];
    await expect(getHotelReservationEscrowTerms(ID, 'guest')).rejects.toMatchObject({ code: 'HOST_WALLET_MISSING' });
  });
  it('lets only the account that booked pay, even with the right wallet', async () => {
    reservation.guest = { firebase_uid: 'guest' };
    await expect(getHotelReservationEscrowTerms(ID, 'guest', GUEST)).resolves.toMatchObject({ amount: 240 });
    await expect(getHotelReservationEscrowTerms(ID, 'other', GUEST)).rejects.toMatchObject({ code: 'RESERVATION_NOT_YOURS' });
  });
  it('rejects malformed IDs before the reservation lookup', async () => {
    await expect(getHotelReservationEscrowTerms('room-1', 'guest')).rejects.toMatchObject({ status: 400 });
  });
});

describe('paying before the hold runs out', () => {
  it('lets a live hold through, and stops a lost one', async () => {
    vi.mocked(hasuraRequest).mockResolvedValueOnce({ live: { affected_rows: 1 } } as never);
    await expect(holdRoomForSubmission(`hotel:${ID}`)).resolves.toBeUndefined();
    vi.mocked(hasuraRequest).mockResolvedValueOnce({ live: { affected_rows: 0 } } as never);
    await expect(holdRoomForSubmission(`hotel:${ID}`)).rejects.toMatchObject({ code: 'RESERVATION_HOLD_EXPIRED' });
  });

  it('ignores apartment escrows', async () => {
    vi.mocked(hasuraRequest).mockClear();
    await holdRoomForSubmission('rental:1:uid');
    await confirmPaidReservation('rental:1:uid');
    expect(hasuraRequest).not.toHaveBeenCalled();
  });

  it('marks a payment for a room another guest has for refund', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(hasuraRequest).mockClear();
    vi.mocked(hasuraRequest).mockRejectedValueOnce(new Error('violates exclusion constraint "reservations_room_date_overlap"'));
    await confirmPaidReservation(`hotel:${ID}`);
    expect(vi.mocked(hasuraRequest).mock.calls[1][0]).toContain('REFUND_DUE');
  });

  it('does not hide other database errors', async () => {
    vi.mocked(hasuraRequest).mockRejectedValueOnce(new Error('down'));
    await expect(confirmPaidReservation(`hotel:${ID}`)).rejects.toThrow('down');
  });
});

describe('hotel escrow projection sync', () => {
  it('only overwrites a projection at or before the incoming status', async () => {
    vi.mocked(hasuraRequest).mockClear();
    vi.mocked(hasuraRequest).mockResolvedValue({} as never);

    // A funding recovery writing captured `funded` must not rewind a
    // projection a dispute already moved on, atomically in the upsert.
    await syncHotelEscrowTransaction(ID, 'CCONTRACT', GUEST, 'funded');
    const fundedMutation = String(vi.mocked(hasuraRequest).mock.calls[0][0]);
    expect(fundedMutation).toContain('where: { escrow_status: { _in:');
    expect(fundedMutation).toContain('"created"');
    expect(fundedMutation).toContain('"funded"');
    expect(fundedMutation).not.toContain('"disputed"');
    expect(fundedMutation).not.toContain('"milestone_approved"');
    expect(fundedMutation).not.toContain('"resolved"');
    expect(fundedMutation).not.toContain('"completed"');

    // The dispute write itself may overwrite funded/milestone_approved,
    // but not a later resolved/completed projection.
    await syncHotelEscrowTransaction(ID, 'CCONTRACT', GUEST, 'disputed');
    const disputedMutation = String(vi.mocked(hasuraRequest).mock.calls[1][0]);
    expect(disputedMutation).toContain('"funded"');
    expect(disputedMutation).toContain('"milestone_approved"');
    expect(disputedMutation).toContain('"disputed"');
    expect(disputedMutation).not.toContain('"resolved"');
    expect(disputedMutation).not.toContain('"completed"');
  });
});
