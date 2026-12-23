ALTER TABLE public.generation_requests ADD COLUMN IF NOT EXISTS quota_charged_at timestamptz;
COMMENT ON COLUMN public.generation_requests.quota_charged_at IS 'When the current claim charged one weekly unit; cleared when a failed claim is refunded.';

-- Free-tier defaults for any account, created idempotently on signup and lazily on first use.
CREATE OR REPLACE FUNCTION public.ensure_account_rows_for(p_user uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_email text;
BEGIN
 IF p_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 SELECT email INTO v_email FROM auth.users WHERE id=p_user;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_user' USING ERRCODE='42501'; END IF;
 INSERT INTO public.profiles(user_id,email,display_name) VALUES(p_user,COALESCE(v_email,''),COALESCE(NULLIF(split_part(COALESCE(v_email,''),'@',1),''),'User')) ON CONFLICT(user_id) DO NOTHING;
 INSERT INTO public.usage_counters(user_id) VALUES(p_user) ON CONFLICT(user_id) DO NOTHING;
 INSERT INTO public.subscriptions(user_id,tier,status) VALUES(p_user,'free','active') ON CONFLICT(user_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.ensure_account_rows_for(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_account_rows_for(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.ensure_account_rows() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 PERFORM public.ensure_account_rows_for(auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.ensure_account_rows() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ensure_account_rows() TO authenticated,service_role;

-- Returns the unit charged by an unfinished claim. Only a saved menu keeps its unit.
CREATE OR REPLACE FUNCTION public.refund_generation_quota(p_user uuid,p_request uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.generation_requests;
BEGIN
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF NOT FOUND OR NOT r.quota_counted OR r.menu_id IS NOT NULL OR r.status='succeeded' THEN RETURN false; END IF;
 UPDATE public.usage_counters SET weekly_menus=greatest(weekly_menus-1,0),updated_at=now()
  WHERE user_id=p_user AND week_start_date=date_trunc('week',COALESCE(r.quota_charged_at,r.created_at) AT TIME ZONE 'UTC')::date;
 UPDATE public.generation_requests SET quota_counted=false,quota_charged_at=NULL,updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.refund_generation_quota(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.refund_generation_quota(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.fail_generation_request(p_user uuid,p_request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.generation_requests;
BEGIN
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' THEN RETURN; END IF;
 PERFORM public.refund_generation_quota(p_user,p_request);
 UPDATE public.generation_requests SET status='failed',error_code='generation_failed',response_status=503,updated_at=now() WHERE user_id=p_user AND request_id=p_request;
END $$;
REVOKE ALL ON FUNCTION public.fail_generation_request(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fail_generation_request(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.cleanup_generation_requests() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE affected integer:=0; minutes integer; r record;
BEGIN
 minutes:=public.generation_pending_expiry_minutes();
 FOR r IN SELECT user_id,request_id FROM public.generation_requests WHERE status='pending' AND COALESCE(quota_charged_at,created_at)<now()-make_interval(mins=>minutes) FOR UPDATE SKIP LOCKED LOOP
  PERFORM public.refund_generation_quota(r.user_id,r.request_id);
  UPDATE public.generation_requests SET status='failed',error_code='generation_abandoned',response_status=503,updated_at=now() WHERE user_id=r.user_id AND request_id=r.request_id;
  affected:=affected+1;
 END LOOP;
 RETURN affected;
END $$;
REVOKE ALL ON FUNCTION public.cleanup_generation_requests() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_generation_requests() TO service_role;

CREATE OR REPLACE FUNCTION public.begin_generation_request(p_user uuid,p_request uuid,p_input_hash text,p_provenance jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.generation_requests; q record; limited record; inserted integer;
BEGIN
 IF p_user IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 IF length(p_input_hash)<>64 OR jsonb_typeof(p_provenance)<>'object' THEN RAISE EXCEPTION 'invalid_generation_request'; END IF;
 PERFORM public.ensure_account_rows_for(p_user);
 INSERT INTO public.generation_requests(user_id,request_id,input_hash,provenance) VALUES(p_user,p_request,p_input_hash,p_provenance) ON CONFLICT(user_id,request_id) DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF r.input_hash<>p_input_hash THEN RETURN jsonb_build_object('state','conflict'); END IF;
 IF inserted=0 THEN
  IF r.status='pending' AND COALESCE(r.quota_charged_at,r.created_at)<now()-make_interval(mins=>public.generation_pending_expiry_minutes()) THEN
   PERFORM public.refund_generation_quota(p_user,p_request);
   UPDATE public.generation_requests SET status='failed',error_code='generation_abandoned',response_status=503,updated_at=now() WHERE user_id=p_user AND request_id=p_request RETURNING * INTO r;
  END IF;
  -- Refunded service/model failures are retryable under the same ID; every other state replays.
  IF r.status<>'failed' THEN
   RETURN jsonb_build_object('state',r.status,'menuId',r.menu_id,'error',r.error_code,'statusCode',r.response_status,'quota',r.quota_result);
  END IF;
 END IF;
 SELECT * INTO limited FROM public.check_rate_limit('user:'||p_user::text,600,8);
 IF NOT limited.allowed THEN
  IF inserted=1 THEN UPDATE public.generation_requests SET status='rejected',error_code='rate_limit_exceeded',response_status=429,updated_at=now() WHERE user_id=p_user AND request_id=p_request; END IF;
  RETURN jsonb_build_object('state','rejected','error','rate_limit_exceeded','statusCode',429);
 END IF;
 SELECT * INTO q FROM public.consume_usage_quota_for('menu',p_user);
 IF NOT q.allowed THEN
  IF inserted=1 THEN UPDATE public.generation_requests SET status='rejected',error_code='quota_exceeded',response_status=429,quota_result=to_jsonb(q),updated_at=now() WHERE user_id=p_user AND request_id=p_request; END IF;
  RETURN jsonb_build_object('state','rejected','error','quota_exceeded','statusCode',429,'quota',to_jsonb(q));
 END IF;
 UPDATE public.generation_requests SET status='pending',error_code=NULL,response_status=NULL,quota_counted=true,quota_charged_at=now(),quota_result=to_jsonb(q),updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN jsonb_build_object('state','started');
END $$;
REVOKE ALL ON FUNCTION public.begin_generation_request(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_generation_request(uuid,uuid,text,jsonb) TO service_role;
COMMENT ON FUNCTION public.cleanup_generation_requests() IS 'Marks expired pending requests abandoned and refunds their unit; the same request ID can then be retried.';