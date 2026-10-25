CREATE OR REPLACE FUNCTION public.finish_generation_request(p_user uuid,p_request uuid,p_input jsonb,p_overview jsonb,p_recipes jsonb,p_latency integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.generation_requests; m public.saved_menus; recipe jsonb;
BEGIN
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'generation_request_missing'; END IF;
 IF r.status='succeeded' THEN RETURN jsonb_build_object('id',r.menu_id); END IF;
 IF r.status<>'pending' OR NOT r.quota_counted THEN RAISE EXCEPTION 'generation_request_not_pending'; END IF;
 IF jsonb_typeof(p_overview)<>'object' OR jsonb_typeof(p_overview->'dishes')<>'array' OR jsonb_typeof(p_recipes)<>'array' OR jsonb_array_length(p_overview->'dishes')<>jsonb_array_length(p_recipes) THEN RAISE EXCEPTION 'invalid_menu_contract'; END IF;
 UPDATE public.generation_requests SET provenance=provenance||jsonb_build_object('latency_ms',p_latency),updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 INSERT INTO public.saved_menus(user_id,generation_request_id,menu_name,carte_blanche_phrase,carte_blanche_symbol,dining_date,diners,location,budget,currency,menu_data,input_data,status)
 VALUES(p_user,p_request,COALESCE(NULLIF(p_overview#>>'{carteBlanche,phrase}',''),'Menu'),COALESCE(p_overview#>>'{carteBlanche,phrase}',''),p_overview#>>'{carteBlanche,symbol}',(p_input->>'date')::date,(p_input->>'persons')::integer,p_input->>'location',(p_input->>'budget')::numeric,p_input->>'currency',p_overview,p_input,'saved') RETURNING * INTO m;
 FOR recipe IN SELECT value FROM jsonb_array_elements(p_recipes) LOOP INSERT INTO public.menu_recipes(menu_id,dish_index,recipe) VALUES(m.id,(recipe->>'dish_index')::integer,recipe->'recipe'); END LOOP;
 UPDATE public.generation_requests SET status='succeeded',menu_id=m.id,updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN jsonb_build_object('id',m.id,'menu_data',m.menu_data,'status',m.status);
END $$;
CREATE OR REPLACE FUNCTION public.stamp_menu_foundation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE settings_hash text; policy_version bigint; boundary jsonb;
BEGIN
 SELECT md5(string_agg(key||':'||version::text,',' ORDER BY key)) INTO settings_hash FROM public.app_settings;
 SELECT max(version) INTO policy_version FROM public.option_policy_versions;
 IF NEW.generation_request_id IS NOT NULL THEN
 SELECT provenance INTO boundary FROM public.generation_requests WHERE user_id=NEW.user_id AND request_id=NEW.generation_request_id AND status='pending' AND quota_counted;
 IF boundary IS NULL THEN RAISE EXCEPTION 'generation_provenance_missing'; END IF;
 END IF;
 NEW.generation_meta:=jsonb_build_object('generator_version',NULL,'model',NULL,'settings_version',NULL,'option_policy_version',NULL,'input_hash',md5(NEW.input_data::text),'language',NEW.input_data->>'language','latency_ms',NULL,'stamp_source','persistence','persistence_settings_version',settings_hash,'persistence_option_policy_version',policy_version)||COALESCE(boundary,'{}'::jsonb);
 IF boundary IS NOT NULL THEN NEW.generation_meta:=NEW.generation_meta||jsonb_build_object('stamp_source','generation'); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.finish_generation_request(uuid,uuid,jsonb,jsonb,jsonb,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_generation_request(uuid,uuid,jsonb,jsonb,jsonb,integer) TO service_role;
REVOKE ALL ON FUNCTION public.stamp_menu_foundation() FROM PUBLIC,anon,authenticated;
COMMENT ON COLUMN public.saved_menus.generation_meta IS 'Immutable server-stamped provenance; request-linked generation carries measured model/settings/policy/latency, clones retain explicitly unavailable generation measurements.';