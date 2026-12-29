-- agent_wallet_links decides which guest an agent acts for (#650), so a deleted
-- user must not leave a working link behind and status must be a known value.
ALTER TABLE public.agent_wallet_links
  ADD CONSTRAINT agent_wallet_links_user_fk
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  ADD CONSTRAINT agent_wallet_links_status_check
    CHECK (status IN ('active', 'revoked'));

CREATE INDEX IF NOT EXISTS agent_wallet_links_user
  ON public.agent_wallet_links (user_id, status);
