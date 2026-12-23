-- Account-existence status for the sign-in email step. Returns only a status and,
-- for provider-only accounts, a coarse provider bucket. Service role only.
CREATE OR REPLACE FUNCTION public.auth_email_status(p_email text)
RETURNS TABLE(status text, provider text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user_id uuid;
  v_confirmed timestamptz;
  v_has_email boolean;
  v_has_google boolean;
  v_has_other boolean;
BEGIN
  IF length(v_email) < 5 OR length(v_email) > 254
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'invalid_email' USING ERRCODE = '22023';
  END IF;

  SELECT u.id, u.email_confirmed_at INTO v_user_id, v_confirmed
  FROM auth.users u
  WHERE lower(u.email) = v_email
    AND u.deleted_at IS NULL
    AND coalesce(u.is_anonymous, false) = false
  ORDER BY u.created_at
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN QUERY SELECT 'not_registered'::text, NULL::text;
    RETURN;
  END IF;

  SELECT coalesce(bool_or(i.provider = 'email'), false),
         coalesce(bool_or(i.provider = 'google'), false),
         coalesce(bool_or(i.provider NOT IN ('email', 'google')), false)
  INTO v_has_email, v_has_google, v_has_other
  FROM auth.identities i
  WHERE i.user_id = v_user_id;

  -- Password accounts (or identity-less accounts) report confirmation state.
  IF v_has_email OR NOT (v_has_google OR v_has_other) THEN
    RETURN QUERY SELECT CASE WHEN v_confirmed IS NULL THEN 'unconfirmed' ELSE 'registered' END::text,
                        NULL::text;
    RETURN;
  END IF;

  RETURN QUERY SELECT 'registered'::text,
                      CASE WHEN v_has_google THEN 'google' ELSE 'other' END::text;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_email_status(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.auth_email_status(text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_email_status(text) TO service_role;
COMMENT ON FUNCTION public.auth_email_status(text) IS
  'Sign-in email step status only (registered/not_registered/unconfirmed + provider bucket); service role only, called by check-email-status.';