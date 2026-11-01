-- Atomic PDF export use: the weekly PDF credit and the refund-eligibility log row are
-- written in one transaction. If the log write fails, the credit update rolls back,
-- so a failed export never consumes a credit and never counts as an export.
-- Replaying the same server-generated export key is idempotent (no second credit).
CREATE OR REPLACE FUNCTION public.use_pdf_export_for(
  p_user uuid,
  p_menu uuid,
  p_menu_pass boolean,
  p_export_key text,
  p_consume boolean
)
RETURNS TABLE(allowed boolean, used integer, quota integer, tier text, logged boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_allowed boolean := true;
  v_used integer;
  v_quota integer;
  v_tier text;
BEGIN
  IF p_user IS NULL OR p_menu IS NULL OR p_menu_pass IS NULL OR p_export_key IS NULL OR p_consume IS NULL THEN
    RAISE EXCEPTION 'invalid_export_use' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.pdf_export_log l WHERE l.export_key = p_export_key AND l.user_id = p_user) THEN
    SELECT uc.weekly_pdfs INTO v_used FROM public.usage_counters uc WHERE uc.user_id = p_user;
    RETURN QUERY SELECT true, v_used, NULL::integer, NULL::text, false;
    RETURN;
  END IF;
  IF p_consume THEN
    SELECT q.allowed, q.used, q.quota, q.tier INTO v_allowed, v_used, v_quota, v_tier
      FROM public.consume_usage_quota_for('pdf', p_user) q;
    IF v_allowed IS NOT TRUE THEN
      RETURN QUERY SELECT false, v_used, v_quota, v_tier, false;
      RETURN;
    END IF;
  END IF;
  IF public.log_pdf_export(p_user, p_menu, p_menu_pass, p_export_key) IS NOT TRUE THEN
    RAISE EXCEPTION 'export_log_unavailable' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY SELECT true, v_used, v_quota, v_tier, true;
END
$function$;

REVOKE ALL ON FUNCTION public.use_pdf_export_for(uuid, uuid, boolean, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_pdf_export_for(uuid, uuid, boolean, text, boolean) TO service_role;
