CREATE OR REPLACE FUNCTION public.export_retention_days() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT COALESCE((SELECT (value->>'int_val')::integer FROM public.app_settings WHERE key='exports.retention_days'), 14);
$$;

REVOKE ALL ON FUNCTION public.export_retention_days() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_retention_days() TO service_role;
COMMENT ON FUNCTION public.export_retention_days() IS 'Reads exports.retention_days setting (default 14); service_role only.';

CREATE OR REPLACE FUNCTION public.cleanup_expired_export_jobs() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  v_days integer;
  v_deleted integer := 0;
BEGIN
  v_days := public.export_retention_days();
  DELETE FROM public.export_jobs
   WHERE created_at < now() - make_interval(days => v_days);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END $$;

REVOKE ALL ON FUNCTION public.cleanup_expired_export_jobs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_export_jobs() TO service_role;
COMMENT ON FUNCTION public.cleanup_expired_export_jobs() IS 'Deletes export_jobs records older than exports.retention_days (default 14 days); files are reproducible and can be expired safely.';
