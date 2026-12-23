ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS subscription_end_notice_dismissed text;
COMMENT ON COLUMN public.profiles.subscription_end_notice_dismissed IS 'Key of the subscription ending whose Billing notice the owner dismissed; a different ending shows the notice again.';

CREATE OR REPLACE FUNCTION public.dismiss_subscription_end_notice(p_key text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  IF p_key IS NULL OR length(p_key) = 0 OR length(p_key) > 200 THEN
    RAISE EXCEPTION 'invalid key' USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles SET subscription_end_notice_dismissed = p_key WHERE user_id = v_uid;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.dismiss_subscription_end_notice(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dismiss_subscription_end_notice(text) TO authenticated, service_role;