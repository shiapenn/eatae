CREATE OR REPLACE FUNCTION public.get_tier_limits(p_tier public.subscription_tier) RETURNS TABLE(weekly_menu_limit integer,weekly_pdf_limit integer,saved_menu_limit integer,can_view_full_recipes boolean,pdf_watermarked boolean) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE enabled boolean; resolved text; menus integer; pdfs integer;
BEGIN
 SELECT (value#>>'{}')::boolean INTO enabled FROM public.app_settings WHERE key='offers.subscription.enabled';
 IF enabled IS NULL THEN RAISE EXCEPTION 'quota_settings_unavailable'; END IF;
 resolved:=CASE WHEN enabled THEN p_tier::text ELSE 'free' END;
 SELECT (value#>>'{}')::integer INTO menus FROM public.app_settings WHERE key='limits.'||resolved||'.weekly_menus';
 SELECT (value#>>'{}')::integer INTO pdfs FROM public.app_settings WHERE key='limits.'||resolved||'.weekly_pdfs';
 IF menus IS NULL OR pdfs IS NULL OR menus<0 OR pdfs<0 THEN RAISE EXCEPTION 'quota_settings_unavailable'; END IF;
 RETURN QUERY SELECT menus,pdfs,-1,(resolved<>'free'),false;
END $$;
REVOKE ALL ON FUNCTION public.get_tier_limits(public.subscription_tier) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_tier_limits(public.subscription_tier) TO service_role;
CREATE OR REPLACE FUNCTION public.get_effective_limits() RETURNS TABLE(weekly_menu_limit integer,weekly_pdf_limit integer,saved_menu_limit integer,can_view_full_recipes boolean,pdf_watermarked boolean) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE tier public.subscription_tier;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 SELECT s.tier INTO tier FROM public.subscriptions s WHERE s.user_id=auth.uid() AND s.status IN ('active','trialing') AND (s.current_period_end IS NULL OR s.current_period_end>now());
 RETURN QUERY SELECT * FROM public.get_tier_limits(COALESCE(tier,'free'));
END $$;
REVOKE ALL ON FUNCTION public.get_effective_limits() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_effective_limits() TO authenticated;
CREATE OR REPLACE FUNCTION public.consume_usage_quota_for(p_kind text,p_user uuid) RETURNS TABLE(allowed boolean,used integer,quota integer,tier text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_tier public.subscription_tier; v_week date; v_limit integer; v_used integer; enabled boolean;
BEGIN
 IF p_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF p_kind NOT IN ('menu','pdf') THEN RAISE EXCEPTION 'Invalid quota kind'; END IF;
 SELECT (value#>>'{}')::boolean INTO enabled FROM public.app_settings WHERE key='offers.subscription.enabled';
 IF enabled IS NULL THEN RAISE EXCEPTION 'quota_settings_unavailable'; END IF;
 SELECT s.tier INTO v_tier FROM public.subscriptions s WHERE s.user_id=p_user AND s.status IN ('active','trialing') AND (s.current_period_end IS NULL OR s.current_period_end>now());
 IF NOT enabled OR v_tier IS NULL THEN v_tier:='free'; END IF;
 SELECT CASE WHEN p_kind='menu' THEN t.weekly_menu_limit ELSE t.weekly_pdf_limit END INTO v_limit FROM public.get_tier_limits(v_tier) t;
 v_week:=date_trunc('week',now() AT TIME ZONE 'UTC')::date;
 INSERT INTO public.usage_counters(user_id) VALUES(p_user) ON CONFLICT(user_id) DO NOTHING;
 UPDATE public.usage_counters uc SET weekly_menus=0,weekly_pdfs=0,week_start_date=v_week,updated_at=now() WHERE uc.user_id=p_user AND uc.week_start_date IS DISTINCT FROM v_week;
 UPDATE public.usage_counters uc SET weekly_menus=uc.weekly_menus+CASE WHEN p_kind='menu' THEN 1 ELSE 0 END,weekly_pdfs=uc.weekly_pdfs+CASE WHEN p_kind='pdf' THEN 1 ELSE 0 END,updated_at=now() WHERE uc.user_id=p_user AND CASE WHEN p_kind='menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END<v_limit RETURNING CASE WHEN p_kind='menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END INTO v_used;
 IF v_used IS NULL THEN
  SELECT CASE WHEN p_kind='menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END INTO v_used FROM public.usage_counters uc WHERE uc.user_id=p_user;
  RETURN QUERY SELECT false,COALESCE(v_used,0),v_limit,v_tier::text;
 ELSE RETURN QUERY SELECT true,v_used,v_limit,v_tier::text;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.consume_usage_quota_for(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_usage_quota_for(text,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.consume_usage_quota(p_kind text) RETURNS TABLE(allowed boolean,used integer,quota integer,tier text) LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT * FROM public.consume_usage_quota_for(p_kind,auth.uid()); $$;
REVOKE ALL ON FUNCTION public.consume_usage_quota(text) FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON FUNCTION public.consume_usage_quota(text) IS 'DEPRECATED: verified server identity calls consume_usage_quota_for; no client quota writes.';
CREATE OR REPLACE FUNCTION public.enforce_saved_menu_limit() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RETURN NEW; END $$;
COMMENT ON FUNCTION public.enforce_saved_menu_limit() IS 'DEPRECATED: storage caps retired; compatibility trigger is a no-op.';