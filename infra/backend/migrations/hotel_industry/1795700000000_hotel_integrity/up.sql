-- Consistency rules the API already follows, now enforced by the database.

-- A booking always has a room, a payer, dates, guests and an amount.
-- guest_user_id stays nullable: older bookings may have no hotel account.
ALTER TABLE hotel_industry.reservations
  ALTER COLUMN room_id        SET NOT NULL,
  ALTER COLUMN wallet_address SET NOT NULL,
  ALTER COLUMN check_in       SET NOT NULL,
  ALTER COLUMN check_out      SET NOT NULL,
  ALTER COLUMN capacity       SET NOT NULL,
  ALTER COLUMN total_amount   SET NOT NULL,
  DROP CONSTRAINT IF EXISTS reservations_dates_check,
  DROP CONSTRAINT IF EXISTS reservations_capacity_check,
  DROP CONSTRAINT IF EXISTS reservations_total_amount_check,
  DROP CONSTRAINT IF EXISTS reservations_status_check,
  ADD CONSTRAINT reservations_dates_check CHECK (check_out > check_in),
  ADD CONSTRAINT reservations_capacity_check CHECK (capacity > 0),
  ADD CONSTRAINT reservations_total_amount_check CHECK (total_amount > 0),
  ADD CONSTRAINT reservations_status_check CHECK (reservation_status IN (
    'PENDING', 'CONFIRMED', 'EXPIRED', 'REFUND_DUE', 'CANCELLED', 'CHECKED_OUT', 'COMPLETED'
  ));

-- The API writes lowercase escrow statuses; the old default and the demo rows
-- were uppercase, so queries for settled bookings could not match them.
UPDATE hotel_industry.escrow_transactions
SET escrow_status = CASE WHEN lower(escrow_status) = 'pending' THEN 'created' ELSE lower(escrow_status) END
WHERE escrow_status <> lower(escrow_status) OR escrow_status = 'pending';

ALTER TABLE hotel_industry.escrow_transactions
  ALTER COLUMN reservation_id SET NOT NULL,
  ALTER COLUMN escrow_status SET DEFAULT 'created',
  DROP CONSTRAINT IF EXISTS escrow_transactions_status_check,
  ADD CONSTRAINT escrow_transactions_status_check CHECK (escrow_status IN (
    'created', 'pending_signature', 'funded', 'active', 'milestone_approved',
    'completed', 'disputed', 'resolved', 'cancelled'
  ));

-- A user is paid in one primary wallet per chain. Keep the newest if a past
-- race left several; this is the one the API already picks.
UPDATE hotel_industry.users_wallets AS wallet
SET is_primary = false
FROM (
  SELECT id, row_number() OVER (
    PARTITION BY user_id, chain_type ORDER BY updated_at DESC, id
  ) AS position
  FROM hotel_industry.users_wallets
  WHERE is_primary
) AS ranked
WHERE ranked.id = wallet.id AND ranked.position > 1;

-- Same rule as public.user_wallets.
ALTER TABLE hotel_industry.users_wallets
  DROP CONSTRAINT IF EXISTS users_wallets_chain_type_check,
  ADD CONSTRAINT users_wallets_chain_type_check CHECK (chain_type IN ('STELLAR'));

DROP INDEX IF EXISTS hotel_industry.idx_users_wallets_is_primary;
CREATE UNIQUE INDEX IF NOT EXISTS users_wallets_one_primary
  ON hotel_industry.users_wallets (user_id, chain_type)
  WHERE is_primary;
