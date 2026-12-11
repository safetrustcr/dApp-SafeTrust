DROP INDEX IF EXISTS hotel_industry.idx_reservations_guest_user_id;

ALTER TABLE hotel_industry.reservations
  DROP COLUMN IF EXISTS guest_user_id;
