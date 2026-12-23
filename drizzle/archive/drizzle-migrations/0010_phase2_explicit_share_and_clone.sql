CREATE OR REPLACE FUNCTION public.set_menu_shared(p_menu uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 UPDATE public.saved_menus SET is_shared=true,status='saved' WHERE id=p_menu AND user_id=auth.uid() AND status<>'deleted';
 IF NOT FOUND THEN RAISE EXCEPTION 'menu_not_found' USING ERRCODE='42501'; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.set_menu_shared(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_menu_shared(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.clone_shared_menu(p_source uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE source public.saved_menus; new_id uuid; cap integer; short_limit integer; used integer; limited record;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':clone',0));
 SELECT * INTO source FROM public.saved_menus WHERE id=p_source AND is_shared=true AND status='saved' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'shared_menu_not_found'; END IF;
 SELECT (value#>>'{}')::integer INTO cap FROM public.app_settings WHERE key='share.clone_daily_cap';
 SELECT (value#>>'{}')::integer INTO short_limit FROM public.app_settings WHERE key='share.clone_rate_limit_10m';
 IF cap IS NULL OR short_limit IS NULL OR cap<0 OR short_limit<0 THEN RAISE EXCEPTION 'clone_settings_unavailable'; END IF;
 SELECT count(*) INTO used FROM public.menu_events WHERE user_id=auth.uid() AND event_type='menu_cloned' AND occurred_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 IF used>=cap THEN RAISE EXCEPTION 'clone_daily_limit'; END IF;
 SELECT * INTO limited FROM public.check_rate_limit('clone:'||auth.uid()::text,600,short_limit);
 IF NOT limited.allowed THEN RAISE EXCEPTION 'clone_rate_limit'; END IF;
 INSERT INTO public.saved_menus(user_id,menu_name,carte_blanche_phrase,carte_blanche_symbol,dining_date,diners,location,budget,currency,menu_data,input_data,status,source_menu_id,is_shared)
 VALUES(auth.uid(),source.menu_name,source.carte_blanche_phrase,source.carte_blanche_symbol,source.dining_date,source.diners,source.location,source.budget,source.currency,source.menu_data,source.input_data,'saved',source.id,false) RETURNING id INTO new_id;
 INSERT INTO public.menu_recipes(menu_id,dish_index,recipe) SELECT new_id,dish_index,recipe FROM public.menu_recipes WHERE menu_id=source.id;
 PERFORM public.emit_menu_event('menu_cloned',auth.uid(),new_id,'{}'::jsonb,'phase2');
 RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.clone_shared_menu(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.clone_shared_menu(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.get_shared_menu_for(p_menu_id uuid,p_viewer uuid DEFAULT NULL) RETURNS TABLE(id uuid,menu_data jsonb,input_data jsonb,status text,carte_blanche_phrase text,carte_blanche_symbol text,location text,dining_date date,diners integer,budget numeric,currency text,menu_name text,created_at timestamptz,updated_at timestamptz,is_owner boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT sm.id,sm.menu_data,CASE WHEN sm.user_id=p_viewer THEN sm.input_data ELSE NULL END,sm.status::text,sm.carte_blanche_phrase,sm.carte_blanche_symbol,sm.location,sm.dining_date,sm.diners,CASE WHEN sm.user_id=p_viewer THEN sm.budget ELSE NULL END,sm.currency,sm.menu_name,sm.created_at,sm.updated_at,(p_viewer IS NOT NULL AND sm.user_id=p_viewer) FROM public.saved_menus sm WHERE sm.id=p_menu_id AND sm.status<>'deleted' AND ((p_viewer IS NOT NULL AND sm.user_id=p_viewer) OR (sm.is_shared AND sm.status='saved')) LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_shared_menu(uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON FUNCTION public.get_shared_menu(uuid) IS 'DEPRECATED: use whitelisted shared-menu endpoint with explicit sharing consent.';