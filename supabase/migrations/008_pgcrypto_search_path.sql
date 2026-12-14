-- SafeDeal Migration 008: Include extensions schema in search_path for pgcrypto
-- Hosted Supabase installs pgcrypto (gen_random_bytes, digest) in `extensions`.

ALTER FUNCTION public.submit_deal(UUID)
  SET search_path = public, extensions;

ALTER FUNCTION public.accept_deal(UUID, TEXT)
  SET search_path = public, extensions;

ALTER FUNCTION public.preview_deal_invite(UUID, TEXT)
  SET search_path = public, extensions;
