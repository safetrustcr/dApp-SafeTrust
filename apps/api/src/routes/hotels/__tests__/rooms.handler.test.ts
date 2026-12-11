import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  getHotelById: vi.fn(), isPlatformAdmin: vi.fn(), findHotelUserByFirebaseUidOrEmail: vi.fn(),
  listRooms: vi.fn(), createRoom: vi.fn(), updateRoom: vi.fn(), deleteRoom: vi.fn(),
}));
vi.mock('../../../services/hotels-db.js', () => db);
vi.mock('../../../services/hotel-rooms-db.js', () => db);

import type { RequestHandler } from 'express';
import { HasuraRequestError } from '../../../services/hasura.js';
import { createRoomHandler, deleteRoomHandler, listRoomsHandler, updateRoomHandler } from '../rooms.handler.js';

const HOTEL = 'a0000000-0000-0000-0000-000000000001';
const ROOM = 'd0000000-0000-0000-0000-000000000001';
const input = { room_number: ' 101 ', room_type_id: 'c0000000-0000-0000-0000-000000000001', price_night: 80, capacity: 2 };

/** Resolves with the response, or rejects with the error passed to next(). */
function call(handler: RequestHandler, options: { id?: string; roomId?: string; body?: unknown } = {}) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    let status = 200;
    const res = { status(code: number) { status = code; return res; }, json(body: unknown) { resolve({ status, body }); return res; } };
    const req = { user: { uid: 'uid-1', email: 'm@example.com' }, params: { id: options.id ?? HOTEL, roomId: options.roomId ?? ROOM }, body: options.body };
    handler(req as any, res as any, reject);
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  db.getHotelById.mockResolvedValue({ id: HOTEL, owner_user_id: 'owner' });
  db.isPlatformAdmin.mockResolvedValue(false);
  db.findHotelUserByFirebaseUidOrEmail.mockResolvedValue({ id: 'owner', role: 'MANAGER' });
});

describe('hotel rooms', () => {
  it('creates a trimmed room with only known fields', async () => {
    db.createRoom.mockResolvedValue({ room_id: ROOM });
    const { status } = await call(createRoomHandler, { body: { ...input, hotel_id: 'other', room_id: 'mine' } });
    expect(status).toBe(201);
    expect(db.createRoom).toHaveBeenCalledWith(HOTEL, { ...input, room_number: '101' });
  });

  it.each([
    ['another manager', { id: 'someone', role: 'MANAGER' }],
    ['a guest', { id: 'owner', role: 'GUEST' }],
    ['an unknown user', null],
  ])('refuses %s on every endpoint', async (_label, user) => {
    db.findHotelUserByFirebaseUidOrEmail.mockResolvedValue(user);
    for (const handler of [listRoomsHandler, createRoomHandler, updateRoomHandler, deleteRoomHandler]) {
      await expect(call(handler, { body: input })).rejects.toMatchObject({ status: 403 });
    }
    for (const method of ['listRooms', 'createRoom', 'updateRoom', 'deleteRoom'] as const) {
      expect(db[method]).not.toHaveBeenCalled();
    }
  });

  it('identifies the manager by uid, never by a token email', async () => {
    db.listRooms.mockResolvedValue({ rooms: [], roomTypes: [] });
    await call(listRoomsHandler);
    expect(db.findHotelUserByFirebaseUidOrEmail).toHaveBeenCalledWith('uid-1');
  });

  it('lets a platform admin manage any hotel', async () => {
    db.isPlatformAdmin.mockResolvedValue(true);
    db.findHotelUserByFirebaseUidOrEmail.mockResolvedValue(null);
    db.updateRoom.mockResolvedValue({ room_id: ROOM });
    expect((await call(updateRoomHandler, { body: { is_available: false } })).status).toBe(200);
    expect(db.updateRoom).toHaveBeenCalledWith(HOTEL, ROOM, { is_available: false });
  });

  it('rejects bad input and ids before writing', async () => {
    await expect(call(createRoomHandler, { body: { ...input, price_night: 0 } })).rejects.toMatchObject({ status: 400, code: 'ROOM_INVALID' });
    await expect(call(updateRoomHandler, { body: {} })).rejects.toMatchObject({ status: 400 });
    await expect(call(listRoomsHandler, { id: 'nope' })).rejects.toMatchObject({ status: 404 });
    await expect(call(deleteRoomHandler, { roomId: 'nope' })).rejects.toMatchObject({ status: 404 });
  });

  it('returns 404 for a room of another hotel', async () => {
    db.updateRoom.mockResolvedValue(null);
    db.deleteRoom.mockResolvedValue(false);
    await expect(call(updateRoomHandler, { body: { capacity: 3 } })).rejects.toMatchObject({ code: 'ROOM_NOT_FOUND' });
    await expect(call(deleteRoomHandler)).rejects.toMatchObject({ code: 'ROOM_NOT_FOUND' });
  });

  it.each([
    ['createRoom', createRoomHandler, 'rooms_unique_number_per_hotel', 'ROOM_NUMBER_TAKEN'],
    ['createRoom', createRoomHandler, 'rooms_room_type_id_fkey', 'ROOM_TYPE_NOT_FOUND'],
    ['deleteRoom', deleteRoomHandler, 'reservations_room_id_fkey', 'ROOM_HAS_RESERVATIONS'],
  ] as const)('%s explains a constraint failure (%#)', async (method, handler, constraint, code) => {
    db[method].mockRejectedValue(new HasuraRequestError(`violates "${constraint}"`));
    await expect(call(handler, { body: input })).rejects.toMatchObject({ code });
  });
});
