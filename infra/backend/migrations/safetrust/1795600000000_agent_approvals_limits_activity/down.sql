-- Reverse 1795600000000_agent_approvals_limits_activity.
--
-- Rows carrying the new agent event types would block restoring the old
-- messages_automated_fields check, so they are deleted first. (This also
-- fires no delete triggers; conversations.last_message_at is not rewound.)

DELETE FROM public.messages
WHERE event_type IN (
  'agent_hold_placed',
  'agent_booking_created',
  'agent_deposit_approved',
  'agent_deposit_declined'
);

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
      'dispute_resolved'
    ))
  );

DROP INDEX IF EXISTS public.idx_agent_payments_user_created;
DROP TABLE IF EXISTS public.agent_payments;

DROP TABLE IF EXISTS public.agent_spending_limits;

DROP INDEX IF EXISTS public.idx_agent_approval_requests_expires_at;
DROP INDEX IF EXISTS public.idx_agent_approval_requests_user_status;
DROP INDEX IF EXISTS public.agent_approval_requests_live_engagement;
DROP TABLE IF EXISTS public.agent_approval_requests;
