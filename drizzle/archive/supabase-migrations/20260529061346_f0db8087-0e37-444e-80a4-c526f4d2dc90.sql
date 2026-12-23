
-- 1. Revoke EXECUTE from anon/authenticated on internal functions (triggers / cron / service-role only)
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_tier() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_payment_contexts() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_rate_limit_windows() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) FROM anon, authenticated, PUBLIC;

-- 2. Revoke anon EXECUTE on auth-only helpers (still callable by authenticated users)
REVOKE EXECUTE ON FUNCTION public.has_role(text) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.ensure_usage_counters_exist() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.reset_weekly_counters_if_needed() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_weekly_menus() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_weekly_pdfs() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_saved_menus() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.decrement_saved_menus() FROM anon, PUBLIC;

-- get_shared_menu intentionally remains callable by anon + authenticated (public sharing).

-- 3. Tighten avatars bucket: prevent listing all files; scope SELECT through the API to owner folder.
--    Direct public URLs (getPublicUrl / CDN) continue to work because the bucket is public.
DROP POLICY IF EXISTS "Avatar images are publicly accessible" ON storage.objects;

CREATE POLICY "Users can list their own avatar folder"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
