-- Agent approvals, spending limits, and payment activity.
--
-- An agent may prepare a booking/deposit for a guest, but the deposit itself
-- is guest-signed (see docs/agent/README.md): agent_approval_requests records
-- the guest's approve/decline decision, agent_spending_limits caps what the
-- agent may spend on the guest's behalf, and agent_payments is the activity
-- ledger for agent-paid fees/charges (e.g. x402).

CREATE TABLE IF NOT EXISTS public.agent_approval_requests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         varchar(255) NOT NULL DEFAULT 'safetrust',
  user_id           text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  escrow_id         uuid REFERENCES public.escrows(id) ON DELETE SET NULL,
  engagement_id     text NOT NULL,
  apartment_id      uuid REFERENCES public.apartments(id) ON DELETE SET NULL,
  agent_wallet      text,
  deposit_amount    numeric(20, 7) NOT NULL CHECK (deposit_amount > 0),
  remaining_amount  numeric(20, 7) NOT NULL CHECK (remaining_amount >= 0),
  total_amount      numeric(20, 7) NOT NULL CHECK (total_amount >= 0),
  asset_code        varchar(10) NOT NULL DEFAULT 'USDC',
  status            varchar(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'declined', 'expired', 'used')),
  pending_action_id uuid REFERENCES public.escrow_pending_actions(id) ON DELETE SET NULL,
  tx_hash           text,
  expires_at        timestamptz NOT NULL,
  decided_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  -- Hasura returns numeric as JSON numbers; keep amounts in the range a JSON
  -- number preserves exactly at 7 decimals (mirrors MAX_AGENT_LIMIT).
  CONSTRAINT agent_approval_requests_precision_safe
    CHECK (deposit_amount <= 100000000 AND remaining_amount <= 100000000 AND total_amount <= 100000000)
);

-- At most one live (pending or approved) approval per engagement, so retries
-- cannot stack duplicate deposit requests for the same booking.
CREATE UNIQUE INDEX IF NOT EXISTS agent_approval_requests_live_engagement
  ON public.agent_approval_requests (engagement_id)
  WHERE status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_agent_approval_requests_user_status
  ON public.agent_approval_requests (user_id, status);

CREATE INDEX IF NOT EXISTS idx_agent_approval_requests_expires_at
  ON public.agent_approval_requests (expires_at);

CREATE TABLE IF NOT EXISTS public.agent_spending_limits (
  user_id        text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  tenant_id      varchar(255) NOT NULL DEFAULT 'safetrust',
  max_per_call   numeric(20, 7) NOT NULL CHECK (max_per_call > 0),
  session_budget numeric(20, 7) NOT NULL CHECK (session_budget > 0),
  max_deposit    numeric(20, 7) NOT NULL CHECK (max_deposit > 0),
  asset_code     varchar(10) NOT NULL DEFAULT 'USDC',
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_spending_limits_max_per_call_within_session
    CHECK (max_per_call <= session_budget),
  -- Hasura returns numeric as JSON numbers; keep limits in the range a JSON
  -- number preserves exactly at 7 decimals (mirrors MAX_AGENT_LIMIT).
  CONSTRAINT agent_spending_limits_precision_safe
    CHECK (max_per_call <= 100000000 AND session_budget <= 100000000 AND max_deposit <= 100000000)
);

CREATE TABLE IF NOT EXISTS public.agent_payments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      varchar(255) NOT NULL DEFAULT 'safetrust',
  user_id        text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  agent_wallet   text,
  kind           text,
  protocol       text NOT NULL DEFAULT 'x402',
  amount         numeric(20, 7) NOT NULL CHECK (amount >= 0 AND amount <= 100000000),
  status         text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('settled', 'failed', 'released', 'expired', 'pending')),
  tx_hash        text,
  apartment_name text,
  reservation_id text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_payments_user_created
  ON public.agent_payments (user_id, created_at DESC);

-- Automated conversation messages for agent activity, alongside the existing
-- escrow lifecycle events. The confirmed-state trigger
-- (require_confirmed_escrow_message_state) returns early for unknown event
-- types, so these pass through without an escrow-state requirement.
ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_automated_fields,
  ADD CONSTRAINT messages_automated_fields CHECK (
    (is_automated = false AND event_type IS NULL AND event_key IS NULL)
    OR
    (is_automated = true AND event_key IS NOT NULL AND event_type IN (
      'escrow_created',
      'escrow_funded',
      'milestone_completed',
      'milestone_approved',
      'funds_released',
      'dispute_opened',
      'dispute_resolved',
      'agent_hold_placed',
      'agent_booking_created',
      'agent_deposit_approved',
      'agent_deposit_declined'
    ))
  );
