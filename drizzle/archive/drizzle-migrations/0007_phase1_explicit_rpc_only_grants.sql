-- Mutations must not rely on RLS alone: remove ambient grants from all client roles.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.app_settings, public.option_catalog, public.app_settings_history, public.option_policy_versions, public.menu_events FROM anon, authenticated;
GRANT SELECT ON public.app_settings TO anon, authenticated;
GRANT SELECT ON public.app_settings_history, public.option_catalog, public.option_policy_versions, public.menu_events TO authenticated;
-- Existing admin-only RPC EXECUTE and read policies are unchanged.