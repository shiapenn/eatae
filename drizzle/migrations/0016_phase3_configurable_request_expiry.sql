CREATE OR REPLACE FUNCTION public.generation_pending_expiry_minutes() RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE minutes integer;
BEGIN
 SELECT (value#>>'{}')::integer INTO minutes FROM public.app_settings WHERE key='generation.request_pending_expiry_minutes' AND value_type='int';
 IF minutes IS NULL OR minutes<1 OR minutes>60 THEN RAISE EXCEPTION 'generation_settings_unavailable'; END IF;
 RETURN minutes;
END $$;
REVOKE ALL ON FUNCTION public.generation_pending_expiry_minutes() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.generation_pending_expiry_minutes() TO service_role;
CREATE OR REPLACE FUNCTION public.cleanup_generation_requests() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE affected integer; minutes integer;
BEGIN
 minutes:=public.generation_pending_expiry_minutes();
 UPDATE public.generation_requests SET status='failed',error_code='generation_abandoned',response_status=503,updated_at=now() WHERE status='pending' AND created_at<now()-make_interval(mins=>minutes);
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected;
END $$;
REVOKE ALL ON FUNCTION public.cleanup_generation_requests() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_generation_requests() TO service_role;
CREATE OR REPLACE FUNCTION public.begin_generation_request(p_user uuid,p_request uuid,p_input_hash text,p_provenance jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.generation_requests; q record; limited record; inserted integer;
BEGIN
 IF p_user IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 IF length(p_input_hash)<>64 OR jsonb_typeof(p_provenance)<>'object' THEN RAISE EXCEPTION 'invalid_generation_request'; END IF;
 INSERT INTO public.generation_requests(user_id,request_id,input_hash,provenance) VALUES(p_user,p_request,p_input_hash,p_provenance) ON CONFLICT(user_id,request_id) DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF r.input_hash<>p_input_hash THEN RETURN jsonb_build_object('state','conflict'); END IF;
 IF inserted=0 THEN
  IF r.status='pending' AND r.created_at<now()-make_interval(mins=>public.generation_pending_expiry_minutes()) THEN
   UPDATE public.generation_requests SET status='failed',error_code='generation_abandoned',response_status=503,updated_at=now() WHERE user_id=p_user AND request_id=p_request RETURNING * INTO r;
  END IF;
  RETURN jsonb_build_object('state',r.status,'menuId',r.menu_id,'error',r.error_code,'statusCode',r.response_status,'quota',r.quota_result);
 END IF;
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
COMMENT ON FUNCTION public.cleanup_generation_requests() IS 'Marks pending requests abandoned using an operator setting; quota and idempotency tombstones remain. Same-request replays also expire lazily without a scheduler dependency.';