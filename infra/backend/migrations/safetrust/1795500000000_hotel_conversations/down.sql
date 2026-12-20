-- Removes hotel threads (and their messages). The corrected message
-- trigger stays: the earlier one rejected every automated message.
-- Hasura: remove hotel_reservation_id from the conversations permissions first.
DELETE FROM public.conversations WHERE hotel_reservation_id IS NOT NULL;

ALTER TABLE public.conversations
  DROP CONSTRAINT IF EXISTS conversations_hotel_reservation_key,
  DROP CONSTRAINT IF EXISTS conversations_one_subject,
  DROP COLUMN IF EXISTS hotel_reservation_id,
  ALTER COLUMN apartment_id SET NOT NULL;
