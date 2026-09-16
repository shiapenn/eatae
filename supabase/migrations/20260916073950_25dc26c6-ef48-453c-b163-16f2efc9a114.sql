-- Allow signed-in users to read only their OWN role rows, so the role check
-- no longer requires a SECURITY DEFINER function to bypass RLS.
GRANT SELECT ON public.user_roles TO authenticated;

DROP POLICY IF EXISTS "Users can view their own roles" ON public.user_roles;
CREATE POLICY "Users can view their own roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- Convert has_role from SECURITY DEFINER to SECURITY INVOKER; it now relies on
-- the own-rows policy above instead of elevated privileges.
CREATE OR REPLACE FUNCTION public.has_role(check_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = check_role
  )
$$;

-- Re-assert least privilege on the remaining SECURITY DEFINER functions.
REVOKE ALL ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_expired_payment_contexts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_expired_rate_limit_windows() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ensure_usage_counters_exist() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_weekly_counters_if_needed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_usage_quota(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_shared_menu(uuid) FROM PUBLIC;