DROP POLICY settings_public_read ON public.app_settings;
CREATE POLICY settings_anon_read ON public.app_settings FOR SELECT TO anon USING (is_public);
CREATE POLICY settings_authenticated_read ON public.app_settings FOR SELECT TO authenticated USING (is_public OR public.has_role('admin'));
REVOKE SELECT ON public.option_policy_versions FROM anon;
DROP POLICY option_policy_public_read ON public.option_policy_versions;
CREATE POLICY option_policy_admin_read ON public.option_policy_versions FOR SELECT TO authenticated USING (public.has_role('admin'));
CREATE OR REPLACE VIEW public.option_policy_current WITH (security_invoker = false, security_barrier = true) AS SELECT version,policy,created_at FROM public.option_policy_versions ORDER BY version DESC LIMIT 1;
COMMENT ON VIEW public.option_policy_current IS 'Intentionally exposes only latest resolved policy, never private catalog snapshots or audit history. Underlying tables remain admin/service-only.';