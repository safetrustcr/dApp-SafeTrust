INSERT INTO hotel_industry.escrow_transactions (
  id, reservation_id, contract_id,
  escrow_status, signer_address,
  escrow_transaction_type
)
VALUES
(
  'f0000000-0000-0000-0000-000000000001'::uuid,
  'e0000000-0000-0000-0000-000000000001'::uuid,
  'HOTEL_TEST_CONTRACT_001',
  'funded',
  'GDRWZPA63DUH45I7S3CIZOJJVO5VJNGTXMEPO54A4W62CVHSJGTBKVPE',
  'single_release'
),
(
  'f0000000-0000-0000-0000-000000000002'::uuid,
  'e0000000-0000-0000-0000-000000000002'::uuid,
  'HOTEL_TEST_CONTRACT_002',
  'created',
  'GCGLGU2QNAXNVD7S57NP7A2QSJX7PUBVHLWUR4QYPRN7QL3ZQZGQZPUK',
  'single_release'
)
ON CONFLICT DO NOTHING;
