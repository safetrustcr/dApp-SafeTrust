DROP INDEX IF EXISTS public.agent_wallet_links_user;

ALTER TABLE public.agent_wallet_links
  DROP CONSTRAINT IF EXISTS agent_wallet_links_status_check,
  DROP CONSTRAINT IF EXISTS agent_wallet_links_user_fk;
