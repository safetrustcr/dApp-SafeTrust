import { describe, expect, it } from 'vitest';
import { validateRoomInput } from '../rooms.js';

const room = { room_number: '101', room_type_id: 'c0000000-0000-0000-0000-000000000001', price_night: 80.5, capacity: 2 };

describe('validateRoomInput', () => {
  it('accepts a complete room', () => {
    expect(validateRoomInput(room).valid).toBe(true);
  });

  it('requires every field on create but not on update', () => {
    expect(Object.keys(validateRoomInput({}).errors)).toEqual(['room_number', 'room_type_id', 'price_night', 'capacity']);
    expect(validateRoomInput({ is_available: false }, { isUpdate: true }).valid).toBe(true);
  });

  it.each([
    ['room_number', ' '], ['room_number', '12345678901'], ['room_number', null],
    ['room_type_id', 'suite'], ['price_night', 0], ['price_night', 1.005], ['price_night', NaN],
    ['price_night', 100_000_000], ['price_night', '80'], ['capacity', 0], ['capacity', 1.5], ['is_available', 'yes'],
  ])('rejects %s = %s', (key, value) => {
    const result = validateRoomInput({ [key]: value }, { isUpdate: true });
    expect(Object.keys(result.errors)).toEqual([key]);
  });
});
