-- Public host profile: only the name fields listing cards show, and only for
-- users who own a live apartment. Lets guest and anonymous roles render
-- "hosted by" without read access to public.users (email, phone, ...).
CREATE OR REPLACE VIEW public.host_profiles AS
SELECT u.id, u.first_name, u.last_name
FROM public.users u
WHERE EXISTS (
  SELECT 1
  FROM public.apartments a
  WHERE a.owner_id = u.id
    AND a.deleted_at IS NULL
);
