export interface RoomInput {
  room_number?: string;
  room_type_id?: string;
  price_night?: number;
  capacity?: number;
  is_available?: boolean;
}

export interface ManagedRoom extends Required<RoomInput> {
  room_id: string;
}

export interface RoomType {
  id: string;
  name: string;
}

export interface RoomValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof RoomInput, string>>;
  message?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validates a room against hotel_industry.rooms. Shared by the form and the
 * API. An update may leave fields out; a create needs all but is_available.
 */
export function validateRoomInput(input: RoomInput, options: { isUpdate?: boolean } = {}): RoomValidationResult {
  const errors: RoomValidationResult['errors'] = {};
  const check = (key: keyof RoomInput, required: boolean, ok: (value: unknown) => boolean, message: string) => {
    const value = input[key];
    if (value === undefined ? required && !options.isUpdate : !ok(value)) errors[key] = message;
  };

  check('room_number', true,
    (value) => typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 10,
    'Room number must be 1 to 10 characters');
  check('room_type_id', true, (value) => typeof value === 'string' && UUID.test(value), 'Choose a room type');
  // numeric(10,2): under 100 million, whole cents.
  check('price_night', true,
    (value) => typeof value === 'number' && value > 0 && value < 100_000_000 && Number(value.toFixed(2)) === value,
    'Price must be above 0, with at most 2 decimals');
  check('capacity', true,
    (value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 100,
    'Capacity must be a whole number from 1 to 100');
  check('is_available', false, (value) => typeof value === 'boolean', 'Availability must be true or false');

  const message = Object.values(errors)[0];
  return { valid: message === undefined, errors, message };
}
