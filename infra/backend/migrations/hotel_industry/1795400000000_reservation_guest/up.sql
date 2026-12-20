-- The account that made the booking. Until now a booking only knew the wallet
-- that pays for it, so the guest could not be identified by a foreign key.
-- Nullable: older bookings may come from a wallet with no hotel account.
ALTER TABLE hotel_industry.reservations
  ADD COLUMN IF NOT EXISTS guest_user_id UUID
  REFERENCES hotel_industry.users(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_reservations_guest_user_id
  ON hotel_industry.reservations (guest_user_id);

-- wallet_address is unique in users_wallets, so each booking has at most one match.
UPDATE hotel_industry.reservations AS reservation
SET guest_user_id = wallet.user_id
FROM hotel_industry.users_wallets AS wallet
WHERE wallet.wallet_address = reservation.wallet_address
  AND reservation.guest_user_id IS NULL;
