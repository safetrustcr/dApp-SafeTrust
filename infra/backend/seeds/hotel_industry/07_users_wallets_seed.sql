INSERT INTO hotel_industry.users_wallets (user_id, wallet_address, chain_type, is_primary)
VALUES
  (
    'b0000000-0000-0000-0000-000000000001'::uuid,
    'GAHOSTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    'STELLAR',
    true
  )
ON CONFLICT (wallet_address) DO NOTHING;
