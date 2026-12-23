-- Synthetic checksum-valid Stellar public key derived from 'safetrust-demo-hotel-owner-00001'
-- (not a real keypair). Preserves any existing primary Stellar wallet for the owner.
INSERT INTO hotel_industry.users_wallets (user_id, wallet_address, chain_type, is_primary)
SELECT
  'b0000000-0000-0000-0000-000000000001'::uuid,
  'GBZWCZTFORZHK43UFVSGK3LPFVUG65DFNQWW653OMVZC2MBQGAYDDNME',
  'STELLAR',
  true
WHERE NOT EXISTS (
  SELECT 1
  FROM hotel_industry.users_wallets
  WHERE user_id = 'b0000000-0000-0000-0000-000000000001'::uuid
    AND chain_type = 'STELLAR'
    AND is_primary = true
)
ON CONFLICT (wallet_address) DO NOTHING;
