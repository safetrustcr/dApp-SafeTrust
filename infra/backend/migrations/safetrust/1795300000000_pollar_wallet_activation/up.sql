CREATE TABLE public.pollar_wallet_activation_requests (
  user_id TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  generation BIGINT NOT NULL CHECK (generation > 0),
  result TEXT NOT NULL DEFAULT 'pending'
    CHECK (result IN ('pending', 'activated', 'conflict')),
  wallet_id UUID REFERENCES public.user_wallets(id) ON DELETE SET NULL
);

CREATE FUNCTION public.claim_pollar_wallet_activation_request(p_user_id TEXT)
RETURNS SETOF public.pollar_wallet_activation_requests
LANGUAGE sql
VOLATILE
AS $$
  INSERT INTO public.pollar_wallet_activation_requests (user_id, generation, result, wallet_id)
  VALUES (p_user_id, 1, 'pending', NULL)
  ON CONFLICT (user_id) DO UPDATE
    SET generation = public.pollar_wallet_activation_requests.generation + 1,
        result = 'pending',
        wallet_id = NULL
  RETURNING *;
$$;

CREATE FUNCTION public.activate_pollar_wallet(
  p_user_id TEXT,
  p_address TEXT,
  p_generation BIGINT
)
RETURNS SETOF public.pollar_wallet_activation_requests
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
  activation_request public.pollar_wallet_activation_requests%ROWTYPE;
  activated_wallet_id UUID;
BEGIN
  SELECT *
  INTO activation_request
  FROM public.pollar_wallet_activation_requests
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND OR activation_request.generation <> p_generation THEN
    RETURN QUERY
      SELECT p_user_id, p_generation, 'superseded'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  INSERT INTO public.user_wallets AS existing_wallet (
    user_id,
    wallet_address,
    chain_type,
    is_primary,
    provider
  )
  VALUES (p_user_id, p_address, 'STELLAR', false, 'pollar')
  ON CONFLICT (wallet_address) DO UPDATE
    SET provider = EXCLUDED.provider
    WHERE existing_wallet.user_id = EXCLUDED.user_id
  RETURNING id INTO activated_wallet_id;

  IF NOT FOUND THEN
    UPDATE public.pollar_wallet_activation_requests
    SET result = 'conflict', wallet_id = NULL
    WHERE user_id = p_user_id;

    RETURN QUERY
      SELECT p_user_id, p_generation, 'conflict'::TEXT, NULL::UUID;
    RETURN;
  END IF;

  UPDATE public.user_wallets
  SET is_primary = false, updated_at = NOW()
  WHERE user_id = p_user_id
    AND is_primary IS TRUE;

  UPDATE public.user_wallets
  SET is_primary = true, provider = 'pollar', updated_at = NOW()
  WHERE id = activated_wallet_id
    AND user_id = p_user_id;

  UPDATE public.pollar_wallet_activation_requests
  SET result = 'activated', wallet_id = activated_wallet_id
  WHERE user_id = p_user_id;

  RETURN QUERY
    SELECT p_user_id, p_generation, 'activated'::TEXT, activated_wallet_id;
END;
$$;
