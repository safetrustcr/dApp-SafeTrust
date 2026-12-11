-- Lets a hotel booking have a message thread, like an apartment's.
--
-- hotel_reservation_id points at hotel_industry.reservations, but has no
-- foreign key: the safetrust tenant can be deployed without hotel_industry.
ALTER TABLE public.conversations
  ALTER COLUMN apartment_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS hotel_reservation_id UUID;

-- A thread is about exactly one thing, and a reservation has one thread.
ALTER TABLE public.conversations
  DROP CONSTRAINT IF EXISTS conversations_one_subject,
  ADD CONSTRAINT conversations_one_subject
    CHECK (num_nonnulls(apartment_id, hotel_reservation_id) = 1),
  DROP CONSTRAINT IF EXISTS conversations_hotel_reservation_key,
  ADD CONSTRAINT conversations_hotel_reservation_key UNIQUE (hotel_reservation_id);

COMMENT ON COLUMN public.conversations.hotel_reservation_id IS
  'hotel_industry.reservations.id; not a foreign key because the tenants deploy separately';

-- The variable was named contract_id, like the column, so Postgres rejected
-- every automated message as ambiguous, and the escrow update with it.
CREATE OR REPLACE FUNCTION public.require_confirmed_escrow_message_state()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  event_contract TEXT;
  confirmed BOOLEAN := FALSE;
BEGIN
  IF NOT NEW.is_automated OR NEW.event_key IS NULL THEN
    RETURN NEW;
  END IF;

  event_contract := split_part(NEW.event_key, ':', 2);
  CASE NEW.event_type
    WHEN 'escrow_created' THEN
      SELECT EXISTS (SELECT 1 FROM public.escrows e WHERE e.contract_id = event_contract AND e.status = 'created') INTO confirmed;
    WHEN 'escrow_funded' THEN
      SELECT EXISTS (SELECT 1 FROM public.escrows e WHERE e.contract_id = event_contract AND e.status = 'funded') INTO confirmed;
    WHEN 'milestone_completed' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.escrow_milestones m
        JOIN public.trustless_work_escrows t ON t.id = m.escrow_id
        WHERE t.contract_id = event_contract AND m.status = 'completed'
      ) INTO confirmed;
    WHEN 'milestone_approved' THEN
      SELECT EXISTS (SELECT 1 FROM public.escrows e WHERE e.contract_id = event_contract AND e.status = 'milestone_approved') INTO confirmed;
    WHEN 'funds_released' THEN
      SELECT EXISTS (SELECT 1 FROM public.escrows e WHERE e.contract_id = event_contract AND e.status = 'completed') INTO confirmed;
    WHEN 'dispute_opened' THEN
      SELECT EXISTS (SELECT 1 FROM public.escrows e WHERE e.contract_id = event_contract AND e.status = 'disputed') INTO confirmed;
    WHEN 'dispute_resolved' THEN
      SELECT EXISTS (SELECT 1 FROM public.escrows e WHERE e.contract_id = event_contract AND e.status = 'resolved') INTO confirmed;
    ELSE
      RETURN NEW;
  END CASE;

  IF NOT confirmed THEN
    RAISE EXCEPTION 'Automated escrow message requires a confirmed transition: %', NEW.event_key
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
