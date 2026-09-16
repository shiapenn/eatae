-- Server-side variants callable ONLY by service_role (edge functions).
CREATE OR REPLACE FUNCTION public.get_shared_menu_for(p_menu_id uuid, p_viewer uuid DEFAULT NULL)
RETURNS TABLE(id uuid, menu_data jsonb, input_data jsonb, status text, carte_blanche_phrase text, carte_blanche_symbol text, location text, dining_date date, diners integer, budget numeric, currency text, menu_name text, created_at timestamp with time zone, updated_at timestamp with time zone, is_owner boolean)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    sm.id, sm.menu_data, sm.input_data, sm.status::text,
    sm.carte_blanche_phrase, sm.carte_blanche_symbol, sm.location,
    sm.dining_date, sm.diners, sm.budget, sm.currency, sm.menu_name,
    sm.created_at, sm.updated_at,
    (p_viewer IS NOT NULL AND sm.user_id = p_viewer) AS is_owner
  FROM public.saved_menus sm
  WHERE sm.id = p_menu_id
    AND (
      sm.status = 'saved'
      OR (sm.status = 'draft' AND sm.user_id IS NOT NULL AND sm.user_id = p_viewer)
    )
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_shared_menu_for(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_shared_menu_for(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.consume_usage_quota_for(p_kind text, p_user uuid)
RETURNS TABLE(allowed boolean, used integer, quota integer, tier text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tier         subscription_tier;
  v_current_week date;
  v_limit        integer;
  v_used         integer;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_kind NOT IN ('menu', 'pdf') THEN
    RAISE EXCEPTION 'Invalid quota kind';
  END IF;

  SELECT s.tier INTO v_tier
  FROM public.subscriptions s
  WHERE s.user_id = p_user
    AND s.status IN ('active', 'trialing', 'past_due');

  IF v_tier IS NULL THEN
    v_tier := 'free';
  END IF;

  SELECT CASE WHEN p_kind = 'menu' THEN t.weekly_menu_limit ELSE t.weekly_pdf_limit END
  INTO v_limit
  FROM public.get_tier_limits(v_tier) t;

  v_current_week := date_trunc('week', (now() AT TIME ZONE 'UTC'))::date;

  INSERT INTO public.usage_counters (user_id)
  VALUES (p_user)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.usage_counters uc
  SET weekly_menus = 0,
      weekly_pdfs = 0,
      week_start_date = v_current_week,
      updated_at = now()
  WHERE uc.user_id = p_user
    AND uc.week_start_date IS DISTINCT FROM v_current_week;

  UPDATE public.usage_counters uc
  SET weekly_menus = uc.weekly_menus + CASE WHEN p_kind = 'menu' THEN 1 ELSE 0 END,
      weekly_pdfs  = uc.weekly_pdfs  + CASE WHEN p_kind = 'pdf'  THEN 1 ELSE 0 END,
      updated_at = now()
  WHERE uc.user_id = p_user
    AND (CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END) < v_limit
  RETURNING (CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END)
  INTO v_used;

  IF v_used IS NULL THEN
    SELECT (CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END)
    INTO v_used
    FROM public.usage_counters uc
    WHERE uc.user_id = p_user;

    RETURN QUERY SELECT false, COALESCE(v_used, v_limit), v_limit, v_tier::text;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_used, v_limit, v_tier::text;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_usage_quota_for(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_usage_quota_for(text, uuid) TO service_role;

-- Clients no longer call the SECURITY DEFINER functions directly; edge functions do.
REVOKE ALL ON FUNCTION public.get_shared_menu(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_usage_quota(text) FROM PUBLIC, anon, authenticated;