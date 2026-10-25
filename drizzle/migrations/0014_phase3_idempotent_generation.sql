CREATE TABLE public.generation_requests (
 user_id uuid NOT NULL, request_id uuid NOT NULL, input_hash text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','rejected')),
 menu_id uuid REFERENCES public.saved_menus(id) ON DELETE SET NULL,
 quota_counted boolean NOT NULL DEFAULT false, error_code text, response_status integer,
 quota_result jsonb, provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,request_id)
);
GRANT SELECT ON public.generation_requests TO authenticated;
GRANT ALL ON public.generation_requests TO service_role;
ALTER TABLE public.generation_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY generation_owner_read ON public.generation_requests FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE INDEX generation_pending_cleanup ON public.generation_requests(created_at) WHERE status='pending';
ALTER TABLE public.saved_menus ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.saved_menus ALTER COLUMN status SET DEFAULT 'saved';
ALTER TABLE public.saved_menus ADD CONSTRAINT saved_menu_retired_draft CHECK (status IN ('saved','deleted')) NOT VALID;
ALTER TABLE public.saved_menus VALIDATE CONSTRAINT saved_menu_retired_draft;
COMMENT ON COLUMN public.saved_menus.status IS 'Auto-saved owner menus or soft deleted; legacy draft enum value is retired.';
ALTER TABLE public.saved_menus ADD COLUMN generation_request_id uuid;
CREATE OR REPLACE FUNCTION public.persist_generated_menu(p_user uuid,p_input jsonb,p_overview jsonb,p_recipes jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.saved_menus; r jsonb;
BEGIN
 IF p_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_overview)<>'object' OR jsonb_typeof(p_overview->'dishes')<>'array' OR jsonb_typeof(p_recipes)<>'array' THEN RAISE EXCEPTION 'invalid_menu_contract'; END IF;
 IF jsonb_array_length(p_overview->'dishes')<>jsonb_array_length(p_recipes) THEN RAISE EXCEPTION 'recipe_count_mismatch'; END IF;
 INSERT INTO public.saved_menus(user_id,menu_name,carte_blanche_phrase,carte_blanche_symbol,dining_date,diners,location,budget,currency,menu_data,input_data,status)
 VALUES(p_user,COALESCE(NULLIF(p_overview#>>'{carteBlanche,phrase}',''),'Menu'),COALESCE(p_overview#>>'{carteBlanche,phrase}',''),p_overview#>>'{carteBlanche,symbol}',(p_input->>'date')::date,(p_input->>'persons')::integer,p_input->>'location',(p_input->>'budget')::numeric,p_input->>'currency',p_overview,p_input,'saved') RETURNING * INTO m;
 FOR r IN SELECT value FROM jsonb_array_elements(p_recipes) LOOP
 INSERT INTO public.menu_recipes(menu_id,dish_index,recipe) VALUES(m.id,(r->>'dish_index')::integer,r->'recipe'); END LOOP;
 RETURN jsonb_build_object('id',m.id,'menu_data',m.menu_data,'status',m.status);
END $$;
CREATE OR REPLACE FUNCTION public.begin_generation_request(p_user uuid,p_request uuid,p_input_hash text,p_provenance jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.generation_requests; q record; limited record; inserted integer;
BEGIN
 IF p_user IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 IF length(p_input_hash)<>64 OR jsonb_typeof(p_provenance)<>'object' THEN RAISE EXCEPTION 'invalid_generation_request'; END IF;
 INSERT INTO public.generation_requests(user_id,request_id,input_hash,provenance) VALUES(p_user,p_request,p_input_hash,p_provenance) ON CONFLICT(user_id,request_id) DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF r.input_hash<>p_input_hash THEN RETURN jsonb_build_object('state','conflict'); END IF;
 IF inserted=0 THEN RETURN jsonb_build_object('state',r.status,'menuId',r.menu_id,'error',r.error_code,'statusCode',r.response_status,'quota',r.quota_result); END IF;
 SELECT * INTO limited FROM public.check_rate_limit('user:'||p_user::text,600,8);
 IF NOT limited.allowed THEN
 UPDATE public.generation_requests SET status='rejected',error_code='rate_limit_exceeded',response_status=429,updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN jsonb_build_object('state','rejected','error','rate_limit_exceeded','statusCode',429);
 END IF;
 SELECT * INTO q FROM public.consume_usage_quota_for('menu',p_user);
 IF NOT q.allowed THEN
 UPDATE public.generation_requests SET status='rejected',error_code='quota_exceeded',response_status=429,quota_result=to_jsonb(q),updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN jsonb_build_object('state','rejected','error','quota_exceeded','statusCode',429,'quota',to_jsonb(q));
 END IF;
 UPDATE public.generation_requests SET quota_counted=true,quota_result=to_jsonb(q),updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN jsonb_build_object('state','started');
END $$;
REVOKE ALL ON FUNCTION public.begin_generation_request(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_generation_request(uuid,uuid,text,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.finish_generation_request(p_user uuid,p_request uuid,p_input jsonb,p_overview jsonb,p_recipes jsonb,p_latency integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.generation_requests; result jsonb;
BEGIN
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'generation_request_missing'; END IF;
 IF r.status='succeeded' THEN RETURN jsonb_build_object('id',r.menu_id); END IF;
 IF r.status<>'pending' OR NOT r.quota_counted THEN RAISE EXCEPTION 'generation_request_not_pending'; END IF;
 result:=public.persist_generated_menu(p_user,p_input,p_overview,p_recipes);
 UPDATE public.saved_menus SET generation_request_id=p_request WHERE id=(result->>'id')::uuid;
 UPDATE public.generation_requests SET status='succeeded',menu_id=(result->>'id')::uuid,provenance=provenance||jsonb_build_object('latency_ms',p_latency),updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.finish_generation_request(uuid,uuid,jsonb,jsonb,jsonb,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_generation_request(uuid,uuid,jsonb,jsonb,jsonb,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.fail_generation_request(p_user uuid,p_request uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE public.generation_requests SET status='failed',error_code='generation_failed',response_status=503,updated_at=now() WHERE user_id=p_user AND request_id=p_request AND status='pending';
$$;
REVOKE ALL ON FUNCTION public.fail_generation_request(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fail_generation_request(uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.cleanup_generation_requests() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE affected integer;
BEGIN
 UPDATE public.generation_requests SET status='failed',error_code='generation_abandoned',response_status=503,updated_at=now() WHERE status='pending' AND created_at<now()-interval '10 minutes';
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected;
END $$;
REVOKE ALL ON FUNCTION public.cleanup_generation_requests() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_generation_requests() TO service_role;
COMMENT ON TABLE public.generation_requests IS 'Durable per-user idempotency tombstones; abandoned requests are failed, never deleted or re-executed. Input hashes and server provenance only, no raw form or recipes.';