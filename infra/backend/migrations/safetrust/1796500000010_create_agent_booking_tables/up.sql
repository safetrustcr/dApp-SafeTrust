CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS safetrust.reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  guest_id text NOT NULL,
  property_id text NOT NULL,
  check_in date NOT NULL,
  check_out date NOT NULL,
  status text NOT NULL DEFAULT 'held',
  escrow_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS safetrust.booking_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  guest_id text NOT NULL,
  property_id text NOT NULL,
  check_in date NOT NULL,
  check_out date NOT NULL,
  status text NOT NULL DEFAULT 'held',
  created_via text NOT NULL DEFAULT 'web',
  agent_wallet text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE safetrust.booking_holds
  ADD CONSTRAINT booking_holds_no_overlap
  EXCLUDE USING gist (property_id WITH =, daterange(check_in, check_out, '[)') WITH &&)
  WHERE (status = 'held');

CREATE TABLE IF NOT EXISTS safetrust.x402_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  idempotency_key text NOT NULL,
  claim_token text,
  payer_address text,
  amount text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS x402_settlements_idempotency
  ON safetrust.x402_settlements (tenant_id, idempotency_key);

CREATE TABLE IF NOT EXISTS safetrust.agent_wallet_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  user_id text NOT NULL,
  wallet_address text NOT NULL,
  label text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS agent_wallet_links_active_address
  ON safetrust.agent_wallet_links (wallet_address) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS safetrust.agent_approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  guest_id text NOT NULL,
  agent_wallet text NOT NULL,
  action text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS safetrust.agent_spending_limits (
  tenant_id text NOT NULL,
  guest_id text NOT NULL,
  agent_wallet text NOT NULL,
  daily_limit text NOT NULL,
  booking_limit text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, guest_id, agent_wallet)
);
