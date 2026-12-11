import type { ManagedRoom, RoomInput, RoomType } from '@safetrust/types';
import { hasuraRequest } from './hasura.js';

const ROOM = 'room_id room_number room_type_id price_night capacity is_available';
type RoomRow = Omit<ManagedRoom, 'price_night'> & { price_night: number | string };
const toRoom = (row: RoomRow): ManagedRoom => ({ ...row, price_night: Number(row.price_night) });

export async function listRooms(hotelId: string): Promise<{ rooms: ManagedRoom[]; roomTypes: RoomType[] }> {
  const data = await hasuraRequest<{ rooms: RoomRow[]; room_types: RoomType[] }>(
    `query HotelRooms($hotelId: uuid!) {
      rooms(where: { hotel_id: { _eq: $hotelId } }, order_by: { room_number: asc }) { ${ROOM} }
      room_types(order_by: { name: asc }) { id name }
    }`, { hotelId },
  );
  return { rooms: data.rooms.map(toRoom), roomTypes: data.room_types };
}

export async function createRoom(hotelId: string, input: RoomInput): Promise<ManagedRoom> {
  const data = await hasuraRequest<{ insert_rooms_one: RoomRow }>(
    `mutation CreateRoom($object: hotel_industry_rooms_insert_input!) {
      insert_rooms_one(object: $object) { ${ROOM} }
    }`, { object: { ...input, hotel_id: hotelId } },
  );
  return toRoom(data.insert_rooms_one);
}

/** Matches on the hotel too, so a manager can't reach another hotel's room. */
export async function updateRoom(hotelId: string, roomId: string, set: RoomInput): Promise<ManagedRoom | null> {
  const data = await hasuraRequest<{ update_rooms: { returning: RoomRow[] } }>(
    `mutation UpdateRoom($hotelId: uuid!, $roomId: uuid!, $set: hotel_industry_rooms_set_input!) {
      update_rooms(where: { room_id: { _eq: $roomId }, hotel_id: { _eq: $hotelId } }, _set: $set) { returning { ${ROOM} } }
    }`, { hotelId, roomId, set },
  );
  const row = data.update_rooms.returning[0];
  return row ? toRoom(row) : null;
}

export async function deleteRoom(hotelId: string, roomId: string): Promise<boolean> {
  const data = await hasuraRequest<{ delete_rooms: { affected_rows: number } }>(
    `mutation DeleteRoom($hotelId: uuid!, $roomId: uuid!) {
      delete_rooms(where: { room_id: { _eq: $roomId }, hotel_id: { _eq: $hotelId } }) { affected_rows }
    }`, { hotelId, roomId },
  );
  return data.delete_rooms.affected_rows > 0;
}
