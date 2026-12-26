-- 1. Atomic, server-side quota check-and-increment
CREATE OR REPLACE FUNCTION public.consume_usage_quota(p_kind text)
RETURNS TABLE(allowed boolean, used integer, quota integer, tier text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid          uuid := auth.uid();
  v_tier         subscription_tier;
  v_current_week date;
  v_limit        integer;
  v_used         integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_kind NOT IN ('menu', 'pdf') THEN
    RAISE EXCEPTION 'Invalid quota kind';
  END IF;

  SELECT s.tier INTO v_tier
  FROM public.subscriptions s
  WHERE s.user_id = v_uid
    AND s.status IN ('active', 'trialing', 'past_due');

  IF v_tier IS NULL THEN
    v_tier := 'free';
  END IF;

  SELECT CASE WHEN p_kind = 'menu' THEN t.weekly_menu_limit ELSE t.weekly_pdf_limit END
  INTO v_limit
  FROM public.get_tier_limits(v_tier) t;

  v_current_week := date_trunc('week', (now() AT TIME ZONE 'UTC'))::date;

  INSERT INTO public.usage_counters (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  -- Reset stale weekly counters before evaluating the quota
  UPDATE public.usage_counters uc
  SET weekly_menus = 0,
      weekly_pdfs = 0,
      week_start_date = v_current_week,
      updated_at = now()
  WHERE uc.user_id = v_uid
    AND uc.week_start_date IS DISTINCT FROM v_current_week;

  -- Atomic conditional increment
  UPDATE public.usage_counters uc
  SET weekly_menus = uc.weekly_menus + CASE WHEN p_kind = 'menu' THEN 1 ELSE 0 END,
      weekly_pdfs  = uc.weekly_pdfs  + CASE WHEN p_kind = 'pdf'  THEN 1 ELSE 0 END,
      updated_at = now()
  WHERE uc.user_id = v_uid
    AND (CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END) < v_limit
  RETURNING (CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END)
  INTO v_used;

  IF v_used IS NULL THEN
    SELECT (CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END)
    INTO v_used
    FROM public.usage_counters uc
    WHERE uc.user_id = v_uid;

    RETURN QUERY SELECT false, COALESCE(v_used, v_limit), v_limit, v_tier::text;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_used, v_limit, v_tier::text;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_usage_quota(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_usage_quota(text) TO authenticated, service_role;

-- 2. Explicit caller checks inside authenticated-callable SECURITY DEFINER helpers
CREATE OR REPLACE FUNCTION public.has_role(check_role text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = check_role
  );
$$;

CREATE OR REPLACE FUNCTION public.ensure_usage_counters_exist()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  INSERT INTO public.usage_counters (user_id)
  VALUES (auth.uid())
  ON CONFLICT (user_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_weekly_counters_if_needed()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  current_week date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  current_week := date_trunc('week', (now() AT TIME ZONE 'UTC'))::date;
  UPDATE public.usage_counters
  SET weekly_menus = 0, weekly_pdfs = 0, week_start_date = current_week, updated_at = now()
  WHERE user_id = auth.uid() AND week_start_date != current_week;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_weekly_menus()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  UPDATE public.usage_counters
  SET weekly_menus = weekly_menus + 1, updated_at = now()
  WHERE user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usage counter not found for user';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_weekly_pdfs()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  UPDATE public.usage_counters
  SET weekly_pdfs = weekly_pdfs + 1, updated_at = now()
  WHERE user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usage counter not found for user';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_saved_menus()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  UPDATE public.usage_counters
  SET total_saved_menus = total_saved_menus + 1, updated_at = now()
  WHERE user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usage counter not found for user';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.decrement_saved_menus()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  UPDATE public.usage_counters
  SET total_saved_menus = GREATEST(total_saved_menus - 1, 0), updated_at = now()
  WHERE user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usage counter not found for user';
  END IF;
END;
$$;

-- 3. Keep the public share RPC anon-callable but drop the blanket PUBLIC grant
REVOKE ALL ON FUNCTION public.get_shared_menu(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_menu(uuid) TO anon, authenticated, service_role;
