-- Legacy counter helpers superseded by consume_usage_quota(): no longer callable by clients.
REVOKE EXECUTE ON FUNCTION public.increment_weekly_menus() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_weekly_pdfs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_weekly_menus() TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_weekly_pdfs() TO service_role;

-- Re-assert least privilege on the remaining SECURITY DEFINER functions.
REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_payment_contexts() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_rate_limit_windows() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_tier() FROM PUBLIC, anon, authenticated;

-- Account-scoped helpers: signed-in users only (each enforces auth.uid() internally).
REVOKE EXECUTE ON FUNCTION public.consume_usage_quota(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ensure_usage_counters_exist() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reset_weekly_counters_if_needed() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.increment_saved_menus() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.decrement_saved_menus() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_role(text) FROM PUBLIC, anon;

-- get_shared_menu intentionally stays anon-callable (public menu sharing, single row by id).