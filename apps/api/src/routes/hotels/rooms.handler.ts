import { validateRoomInput, type RoomInput } from '@safetrust/types';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import { HasuraRequestError } from '../../services/hasura.js';
import { findHotelUserByFirebaseUidOrEmail, getHotelById, isPlatformAdmin } from '../../services/hotels-db.js';
import { createRoom, deleteRoom, listRooms, updateRoom } from '../../services/hotel-rooms-db.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns the hotel id once the caller is its owning manager or an admin. */
async function requireManagedHotel(req: AuthenticatedRequest): Promise<string> {
  const { id } = req.params;
  const hotel = UUID.test(id) ? await getHotelById(id) : null;
  if (!hotel) throw new ApiError(404, 'HOTEL_NOT_FOUND', 'Hotel not found.');
  if (await isPlatformAdmin(req.user.uid)) return hotel.id;
  // By uid only: the email on a token may be unverified.
  const user = await findHotelUserByFirebaseUidOrEmail(req.user.uid);
  if (user?.role !== 'MANAGER' || user.id !== hotel.owner_user_id) {
    throw new ApiError(403, 'HOTEL_NOT_YOURS', 'You do not have permission to manage this hotel.');
  }
  return hotel.id;
}

function roomIdOf(req: AuthenticatedRequest): string {
  if (!UUID.test(req.params.roomId)) throw new ApiError(404, 'ROOM_NOT_FOUND', 'Room not found.');
  return req.params.roomId;
}

function readRoom(body: unknown, isUpdate: boolean): RoomInput {
  const input = (body && typeof body === 'object' ? body : {}) as RoomInput;
  const { valid, message } = validateRoomInput(input, { isUpdate });
  if (!valid) throw new ApiError(400, 'ROOM_INVALID', message!);
  const room: RoomInput = {};
  if (input.room_number !== undefined) room.room_number = input.room_number.trim();
  if (input.room_type_id !== undefined) room.room_type_id = input.room_type_id;
  if (input.price_night !== undefined) room.price_night = input.price_night;
  if (input.capacity !== undefined) room.capacity = input.capacity;
  if (input.is_available !== undefined) room.is_available = input.is_available;
  if (Object.keys(room).length === 0) throw new ApiError(400, 'ROOM_INVALID', 'Nothing to change.');
  return room;
}

/** Turns the database's own constraint failures into answers for the form. */
function roomWriteError(error: unknown): unknown {
  if (!(error instanceof HasuraRequestError)) return error;
  if (/rooms_unique_number_per_hotel/.test(error.message)) {
    return new ApiError(409, 'ROOM_NUMBER_TAKEN', 'This hotel already has a room with that number.');
  }
  if (/rooms_room_type_id_fkey/.test(error.message)) {
    return new ApiError(400, 'ROOM_TYPE_NOT_FOUND', 'Choose a room type from the list.');
  }
  if (/reservations_room_id_fkey/.test(error.message)) {
    return new ApiError(409, 'ROOM_HAS_RESERVATIONS', 'This room has reservations. Mark it unavailable instead.');
  }
  return error;
}

async function write<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw roomWriteError(error);
  }
}

export const listRoomsHandler = asyncHandler(async (req: AuthenticatedRequest, res) => {
  res.json(await listRooms(await requireManagedHotel(req)));
});

export const createRoomHandler = asyncHandler(async (req: AuthenticatedRequest, res) => {
  const hotelId = await requireManagedHotel(req);
  const input = readRoom(req.body, false);
  res.status(201).json({ room: await write(() => createRoom(hotelId, input)) });
});

export const updateRoomHandler = asyncHandler(async (req: AuthenticatedRequest, res) => {
  const hotelId = await requireManagedHotel(req);
  const roomId = roomIdOf(req);
  const input = readRoom(req.body, true);
  const room = await write(() => updateRoom(hotelId, roomId, input));
  if (!room) throw new ApiError(404, 'ROOM_NOT_FOUND', 'Room not found.');
  res.json({ room });
});

export const deleteRoomHandler = asyncHandler(async (req: AuthenticatedRequest, res) => {
  const hotelId = await requireManagedHotel(req);
  const roomId = roomIdOf(req);
  if (!await write(() => deleteRoom(hotelId, roomId))) throw new ApiError(404, 'ROOM_NOT_FOUND', 'Room not found.');
  res.json({ success: true, id: roomId });
});
