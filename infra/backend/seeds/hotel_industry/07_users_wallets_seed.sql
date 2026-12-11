-- The demo guests' wallets, matching reservations.wallet_address. Nobody holds
-- their secret keys. The manager has none: the hotel owner must connect a real
-- wallet before taking payments, so deposits never reach an unowned address.
INSERT INTO hotel_industry.users_wallets (user_id, wallet_address, chain_type, is_primary)
VALUES
('b0000000-0000-0000-0000-000000000002'::uuid, 'GDRWZPA63DUH45I7S3CIZOJJVO5VJNGTXMEPO54A4W62CVHSJGTBKVPE', 'STELLAR', true),
('b0000000-0000-0000-0000-000000000003'::uuid, 'GCGLGU2QNAXNVD7S57NP7A2QSJX7PUBVHLWUR4QYPRN7QL3ZQZGQZPUK', 'STELLAR', true)
ON CONFLICT DO NOTHING;
