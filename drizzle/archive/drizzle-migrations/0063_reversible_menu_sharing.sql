-- WP-6: Reversible menu sharing — owner-only RPC to make a saved menu private again.
-- Guests requesting an unshared menu via menu-content receive 404 (not_found).

CREATE OR REPLACE FUNCTION public.set_menu_unshared(p_menu uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.saved_menus
  SET is_shared = false
  WHERE id = p_menu
    AND user_id = auth.uid()
    AND status = 'saved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'menu_not_found' USING ERRCODE = '42501';
  END IF;

  RETURN true;
END $function$;

REVOKE ALL ON FUNCTION public.set_menu_unshared(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_menu_unshared(uuid) TO authenticated;
COMMENT ON FUNCTION public.set_menu_unshared(uuid) IS 'wp6-reversible-sharing-v1: owner-only RPC to unshare a saved menu (sets is_shared = false).';
