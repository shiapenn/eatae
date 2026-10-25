CREATE OR REPLACE FUNCTION public.clone_shared_menu(p_source uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE source public.saved_menus; new_id uuid; cap integer; short_limit integer; used integer; limited record; safe_input jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':clone',0));
 SELECT * INTO source FROM public.saved_menus WHERE id=p_source AND is_shared=true AND status='saved' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'shared_menu_not_found'; END IF;
 SELECT (value#>>'{}')::integer INTO cap FROM public.app_settings WHERE key='share.clone_daily_cap';
 SELECT (value#>>'{}')::integer INTO short_limit FROM public.app_settings WHERE key='share.clone_rate_limit';
 IF cap IS NULL OR short_limit IS NULL OR cap<0 OR short_limit<0 THEN RAISE EXCEPTION 'clone_settings_unavailable'; END IF;
 SELECT count(*) INTO used FROM public.menu_events WHERE user_id=auth.uid() AND event_type='menu_cloned' AND occurred_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 IF used>=cap THEN RAISE EXCEPTION 'clone_daily_limit'; END IF;
 SELECT * INTO limited FROM public.check_rate_limit('clone:'||auth.uid()::text,600,short_limit);
 IF NOT limited.allowed THEN RAISE EXCEPTION 'clone_rate_limit'; END IF;
 -- A clone owns its recipes, not its source owner's private generation context.
 safe_input:=jsonb_build_object('location',source.location,'date',source.dining_date,'persons',source.diners,'currency',source.currency,'language',COALESCE(source.input_data->>'language','en'),'budget',0,'devices',jsonb_build_array(),'specialIngredient','');
 INSERT INTO public.saved_menus(user_id,menu_name,carte_blanche_phrase,carte_blanche_symbol,dining_date,diners,location,budget,currency,menu_data,input_data,status,source_menu_id,is_shared)
 VALUES(auth.uid(),source.menu_name,source.carte_blanche_phrase,source.carte_blanche_symbol,source.dining_date,source.diners,source.location,0,source.currency,source.menu_data,safe_input,'saved',source.id,false) RETURNING id INTO new_id;
 INSERT INTO public.menu_recipes(menu_id,dish_index,recipe) SELECT new_id,dish_index,recipe FROM public.menu_recipes WHERE menu_id=source.id;
 PERFORM public.emit_menu_event('menu_cloned',auth.uid(),new_id,'{}'::jsonb,'phase2');
 RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.clone_shared_menu(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.clone_shared_menu(uuid) TO authenticated;
COMMENT ON FUNCTION public.clone_shared_menu(uuid) IS 'Clone shared overview and protected recipes atomically without copying private source input or purchases.';