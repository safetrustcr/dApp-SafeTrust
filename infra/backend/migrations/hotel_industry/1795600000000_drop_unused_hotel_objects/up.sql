-- Removes hotel objects that no API, frontend, MCP or metadata query uses.
-- Refuses to run if any of them holds data, so nothing is lost silently.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM hotel_industry.escrow_transaction_users)
     OR EXISTS (SELECT 1 FROM hotel_industry.pricing_rules)
     OR EXISTS (SELECT 1 FROM hotel_industry.reservations WHERE reservation_id IS NOT NULL)
     OR EXISTS (
       SELECT 1 FROM hotel_industry.escrow_transactions
       WHERE http_status_code IS NOT NULL OR escrow_payload IS NOT NULL OR fund_payload IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Hotel objects about to be dropped contain data: back it up or move it first';
  END IF;
END;
$$;

-- Participants are already known: reservations.guest_user_id and hotels.owner_user_id.
DROP TABLE hotel_industry.escrow_transaction_users;

-- A price is rooms.price_night. These rules named room types as free text
-- instead of referencing room_types, and nothing applied them.
DROP TABLE hotel_industry.pricing_rules;

-- A second, always empty ID next to reservations.id.
ALTER TABLE hotel_industry.reservations DROP COLUMN reservation_id;

-- Never written by the API. public.escrows holds the payment itself.
ALTER TABLE hotel_industry.escrow_transactions
  DROP COLUMN transaction_type,
  DROP COLUMN http_status_code,
  DROP COLUMN escrow_payload,
  DROP COLUMN fund_payload;

-- Each repeats the leading column of a UNIQUE constraint's index.
DROP INDEX IF EXISTS hotel_industry.idx_room_types_name;
DROP INDEX IF EXISTS hotel_industry.idx_rooms_hotel_id;
DROP INDEX IF EXISTS hotel_industry.idx_hotel_images_hotel_id;
