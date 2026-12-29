CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS public.reservations (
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

CREATE TABLE IF NOT EXISTS public.booking_holds (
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

ALTER TABLE public.booking_holds
  ADD CONSTRAINT booking_holds_no_overlap
  EXCLUDE USING gist (property_id WITH =, daterange(check_in, check_out, '[)') WITH &&)
  WHERE (status = 'held');

CREATE TABLE IF NOT EXISTS public.x402_settlements (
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
  ON public.x402_settlements (tenant_id, idempotency_key);

CREATE TABLE IF NOT EXISTS public.agent_wallet_links (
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
  ON public.agent_wallet_links (wallet_address) WHERE status = 'active';

-- agent_approval_requests and agent_spending_limits already exist: they belong to
-- 1795600000000_agent_approvals_limits_activity, so this migration must not
-- create them here or drop them in down.sql.
