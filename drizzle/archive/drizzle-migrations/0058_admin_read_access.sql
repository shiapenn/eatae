-- Task AC: Admin read access for public.payments ledger and privacy-safe PDF export audit listing.
-- 1. Admin SELECT policy on public.payments (matches existing admin policies in 0001/0002).
DROP POLICY IF EXISTS payments_admin_read ON public.payments;
CREATE POLICY payments_admin_read
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (public.has_role('admin'));

-- 2. Admin-only SECURITY DEFINER reader for public.pdf_export_log.
--    Returns only non-PII operational fields (no email, no user_id, no export_key).
CREATE OR REPLACE FUNCTION public.admin_list_pdf_exports(p_limit int DEFAULT 100)
RETURNS TABLE (
  exported_at timestamptz,
  menu_pass_at_export boolean,
  menu_id_prefix text,
  has_subscription boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit int := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 1000);
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    l.created_at AS exported_at,
    l.menu_pass_at_export,
    left(l.menu_id::text, 8) AS menu_id_prefix,
    (l.subscription_id IS NOT NULL) AS has_subscription
  FROM public.pdf_export_log l
  ORDER BY l.created_at DESC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_pdf_exports(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_pdf_exports(int) TO authenticated;

COMMENT ON FUNCTION public.admin_list_pdf_exports(int) IS
  'Admin-only listing of recent PDF export log entries without PII (no email, user_id, or export_key).';
