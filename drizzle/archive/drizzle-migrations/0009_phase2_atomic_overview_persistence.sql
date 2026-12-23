CREATE OR REPLACE FUNCTION public.persist_generated_menu(p_user uuid,p_input jsonb,p_overview jsonb,p_recipes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.saved_menus; r jsonb;
BEGIN
 IF jsonb_typeof(p_overview)<>'object' OR jsonb_typeof(p_overview->'dishes')<>'array' OR jsonb_typeof(p_recipes)<>'array' THEN RAISE EXCEPTION 'invalid_menu_contract'; END IF;
 IF jsonb_array_length(p_overview->'dishes')<>jsonb_array_length(p_recipes) THEN RAISE EXCEPTION 'recipe_count_mismatch'; END IF;
 INSERT INTO public.saved_menus(user_id,menu_name,carte_blanche_phrase,carte_blanche_symbol,dining_date,diners,location,budget,currency,menu_data,input_data,status)
 VALUES(p_user,COALESCE(NULLIF(p_overview#>>'{carteBlanche,phrase}',''),'Menu'),COALESCE(p_overview#>>'{carteBlanche,phrase}',''),p_overview#>>'{carteBlanche,symbol}',(p_input->>'date')::date,(p_input->>'persons')::integer,p_input->>'location',(p_input->>'budget')::numeric,p_input->>'currency',p_overview,p_input,'draft') RETURNING * INTO m;
 FOR r IN SELECT value FROM jsonb_array_elements(p_recipes) LOOP
  INSERT INTO public.menu_recipes(menu_id,dish_index,recipe) VALUES(m.id,(r->>'dish_index')::integer,r->'recipe');
 END LOOP;
 RETURN jsonb_build_object('id',m.id,'menu_data',m.menu_data,'status',m.status);
END $$;
REVOKE ALL ON FUNCTION public.persist_generated_menu(uuid,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.persist_generated_menu(uuid,jsonb,jsonb,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.protect_menu_overview() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF jsonb_path_exists(NEW.menu_data,'$.**.recipe') OR jsonb_path_exists(NEW.menu_data,'$.**.ingredients') OR jsonb_path_exists(NEW.menu_data,'$.**.steps') OR jsonb_path_exists(NEW.menu_data,'$.**.tips') THEN RAISE EXCEPTION 'recipe_content_not_allowed_in_overview' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER overview_recipe_boundary BEFORE INSERT OR UPDATE OF menu_data ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.protect_menu_overview();
REVOKE ALL ON FUNCTION public.protect_menu_overview() FROM PUBLIC,anon,authenticated;
REVOKE INSERT ON public.saved_menus FROM anon,authenticated;
REVOKE UPDATE ON public.saved_menus FROM anon,authenticated;
GRANT UPDATE(status,menu_name) ON public.saved_menus TO authenticated;
COMMENT ON COLUMN public.saved_menus.menu_data IS 'Whitelisted overview only. Full recipes are protected in menu_recipes; clients cannot insert or mutate overview/input/owner.';