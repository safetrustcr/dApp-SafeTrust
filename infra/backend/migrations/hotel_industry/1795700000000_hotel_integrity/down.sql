-- The status and primary wallet clean-ups are data fixes and are not undone.
DROP INDEX IF EXISTS hotel_industry.users_wallets_one_primary;
CREATE INDEX IF NOT EXISTS idx_users_wallets_is_primary ON hotel_industry.users_wallets (is_primary);

ALTER TABLE hotel_industry.users_wallets
  DROP CONSTRAINT IF EXISTS users_wallets_chain_type_check;

ALTER TABLE hotel_industry.escrow_transactions
  DROP CONSTRAINT IF EXISTS escrow_transactions_status_check,
  ALTER COLUMN escrow_status SET DEFAULT 'PENDING',
  ALTER COLUMN reservation_id DROP NOT NULL;

ALTER TABLE hotel_industry.reservations
  DROP CONSTRAINT IF EXISTS reservations_status_check,
  DROP CONSTRAINT IF EXISTS reservations_total_amount_check,
  DROP CONSTRAINT IF EXISTS reservations_capacity_check,
  DROP CONSTRAINT IF EXISTS reservations_dates_check,
  ALTER COLUMN total_amount   DROP NOT NULL,
  ALTER COLUMN capacity       DROP NOT NULL,
  ALTER COLUMN check_out      DROP NOT NULL,
  ALTER COLUMN check_in       DROP NOT NULL,
  ALTER COLUMN wallet_address DROP NOT NULL,
  ALTER COLUMN room_id        DROP NOT NULL;
