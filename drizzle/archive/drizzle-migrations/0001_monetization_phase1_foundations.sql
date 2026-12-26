CREATE TABLE public.app_settings (
 key text PRIMARY KEY,
 group_name text NOT NULL,
 value_type text NOT NULL CHECK (value_type IN ('bool','int','money_cents','text_i18n','enum','enum_set','ref')),
 value jsonb NOT NULL,
 constraints jsonb NOT NULL DEFAULT '{}',
 description jsonb NOT NULL DEFAULT '{}',
 affects text[] NOT NULL DEFAULT '{}',
 is_public boolean NOT NULL DEFAULT false,
 audit_only boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 1 CHECK (version > 0),
 updated_by uuid,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.app_settings TO anon, authenticated;
GRANT ALL ON public.app_settings TO service_role;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY settings_public_read ON public.app_settings FOR SELECT TO anon, authenticated USING (is_public OR public.has_role('admin'));

CREATE TABLE public.app_settings_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 key text NOT NULL REFERENCES public.app_settings(key),
 old_value jsonb NOT NULL,
 new_value jsonb NOT NULL,
 version integer NOT NULL,
 changed_by uuid,
 changed_at timestamptz NOT NULL DEFAULT now(),
 reason text NOT NULL,
 rolled_back_from bigint REFERENCES public.app_settings_history(id)
);
GRANT SELECT ON public.app_settings_history TO authenticated;
GRANT ALL ON public.app_settings_history TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.app_settings_history_id_seq TO service_role;
ALTER TABLE public.app_settings_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY settings_history_admin_read ON public.app_settings_history FOR SELECT TO authenticated USING (public.has_role('admin'));

CREATE TABLE public.option_catalog (
 option_id text PRIMARY KEY,
 kind text NOT NULL CHECK (kind IN ('method','preference')),
 tier_required text NOT NULL CHECK (tier_required IN ('free','subscription')),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','hidden','retired')),
 sort_order integer NOT NULL DEFAULT 0,
 notes text NOT NULL DEFAULT '',
 updated_by uuid,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.option_catalog TO authenticated;
GRANT ALL ON public.option_catalog TO service_role;
ALTER TABLE public.option_catalog ENABLE ROW LEVEL SECURITY;
CREATE POLICY option_catalog_admin_read ON public.option_catalog FOR SELECT TO authenticated USING (public.has_role('admin'));

CREATE TABLE public.option_policy_versions (
 version bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 policy jsonb NOT NULL,
 catalog_snapshot jsonb NOT NULL,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 reason text NOT NULL DEFAULT 'seed',
 rolled_back_from bigint REFERENCES public.option_policy_versions(version)
);
GRANT SELECT ON public.option_policy_versions TO anon, authenticated;
GRANT ALL ON public.option_policy_versions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.option_policy_versions_version_seq TO service_role;
ALTER TABLE public.option_policy_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY option_policy_public_read ON public.option_policy_versions FOR SELECT TO anon, authenticated USING (true);
CREATE VIEW public.option_policy_current WITH (security_invoker = true) AS SELECT version,policy,created_at FROM public.option_policy_versions ORDER BY version DESC LIMIT 1;
GRANT SELECT ON public.option_policy_current TO anon, authenticated, service_role;

CREATE TABLE public.menu_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 occurred_at timestamptz NOT NULL DEFAULT now(),
 user_id uuid,
 anon_session_id text,
 menu_id uuid,
 event_type text NOT NULL,
 props jsonb NOT NULL DEFAULT '{}',
 app_version text NOT NULL,
 source text NOT NULL CHECK (source IN ('client','server'))
);
GRANT SELECT ON public.menu_events TO authenticated;
GRANT ALL ON public.menu_events TO service_role;
ALTER TABLE public.menu_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY menu_events_admin_read ON public.menu_events FOR SELECT TO authenticated USING (public.has_role('admin'));
CREATE INDEX menu_events_menu_type_time ON public.menu_events(menu_id,event_type,occurred_at);
CREATE INDEX menu_events_retention ON public.menu_events(occurred_at);
ALTER TABLE public.saved_menus ADD COLUMN generation_meta jsonb NOT NULL DEFAULT '{}';

CREATE FUNCTION public.reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN RAISE EXCEPTION 'audit_log_is_append_only' USING ERRCODE='42501'; END $$;
CREATE TRIGGER settings_history_immutable BEFORE UPDATE OR DELETE ON public.app_settings_history FOR EACH ROW EXECUTE FUNCTION public.reject_audit_mutation();
CREATE TRIGGER option_policy_immutable BEFORE UPDATE OR DELETE ON public.option_policy_versions FOR EACH ROW EXECUTE FUNCTION public.reject_audit_mutation();
REVOKE ALL ON FUNCTION public.reject_audit_mutation() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.validate_setting_value(p_type text,p_value jsonb,p_constraints jsonb) RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE lang text; content text; token text; n numeric; item jsonb;
BEGIN
 IF p_value IS NULL OR p_value='null'::jsonb THEN RAISE EXCEPTION 'setting_value_required'; END IF;
 IF p_type='bool' THEN
  IF jsonb_typeof(p_value)<>'boolean' THEN RAISE EXCEPTION 'expected_boolean'; END IF;
 ELSIF p_type IN ('int','money_cents') THEN
  IF jsonb_typeof(p_value)<>'number' THEN RAISE EXCEPTION 'expected_integer'; END IF;
  n:=(p_value#>>'{}')::numeric;
  IF n<>trunc(n) OR n<COALESCE((p_constraints->>'min')::numeric,0) OR n>COALESCE((p_constraints->>'max')::numeric,1000000) THEN RAISE EXCEPTION 'setting_out_of_range'; END IF;
 ELSIF p_type='text_i18n' THEN
  IF jsonb_typeof(p_value)<>'object' OR p_value - ARRAY['en','zh'] <> '{}'::jsonb THEN RAISE EXCEPTION 'expected_en_zh_object'; END IF;
  FOREACH lang IN ARRAY ARRAY['en','zh'] LOOP
   IF jsonb_typeof(p_value->lang)<>'string' OR length(trim(COALESCE(p_value->>lang,'')))=0 THEN RAISE EXCEPTION 'both_languages_required'; END IF;
   content:=p_value->>lang;
   IF length(content)>COALESCE((p_constraints->>'max_length')::integer,4000) THEN RAISE EXCEPTION 'copy_too_long'; END IF;
   FOR token IN SELECT m[1] FROM regexp_matches(content,'\{([^{}]+)\}','g') AS m LOOP
    IF NOT COALESCE(p_constraints->'placeholders','[]'::jsonb) ? token THEN RAISE EXCEPTION 'invalid_placeholder: %',token; END IF;
   END LOOP;
   IF regexp_replace(content,'\{[^{}]+\}','','g') ~ '[{}]' THEN RAISE EXCEPTION 'invalid_placeholder_syntax'; END IF;
  END LOOP;
 ELSIF p_type IN ('enum','ref') THEN
  IF jsonb_typeof(p_value)<>'string' OR length(trim(p_value#>>'{}'))=0 THEN RAISE EXCEPTION 'expected_nonempty_string'; END IF;
  IF p_constraints ? 'enum' AND NOT (p_constraints->'enum') ? (p_value#>>'{}') THEN RAISE EXCEPTION 'invalid_enum_value'; END IF;
 ELSIF p_type='enum_set' THEN
  IF jsonb_typeof(p_value)<>'array' THEN RAISE EXCEPTION 'expected_enum_set'; END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(p_value) LOOP
   IF jsonb_typeof(item)<>'string' OR NOT (p_constraints->'enum') ? (item#>>'{}') THEN RAISE EXCEPTION 'invalid_enum_value'; END IF;
  END LOOP;
 ELSE RAISE EXCEPTION 'unknown_setting_type'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.validate_setting_value(text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.audit_setting_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 INSERT INTO public.app_settings_history(key,old_value,new_value,version,changed_by,reason,rolled_back_from)
 VALUES(NEW.key,OLD.value,NEW.value,NEW.version,auth.uid(),COALESCE(NULLIF(current_setting('eatae.change_reason',true),''),'service maintenance'),NULLIF(current_setting('eatae.rollback_from',true),'')::bigint);
 RETURN NEW;
END $$;
CREATE TRIGGER settings_audit AFTER UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.audit_setting_change();
REVOKE ALL ON FUNCTION public.audit_setting_change() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.publish_option_policy(p_reason text,p_rollback bigint DEFAULT NULL) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result bigint; cap integer;
BEGIN
 SELECT (value#>>'{}')::integer INTO cap FROM public.app_settings WHERE key='options.free_max_preferences';
 IF cap IS NULL THEN RAISE EXCEPTION 'option_settings_unavailable'; END IF;
 INSERT INTO public.option_policy_versions(policy,catalog_snapshot,created_by,reason,rolled_back_from)
 SELECT jsonb_build_object('premiumIds',COALESCE(jsonb_agg(option_id ORDER BY option_id) FILTER (WHERE tier_required='subscription' AND status='active'),'[]'::jsonb),'freeMaxPrefs',cap,'retiredIds',COALESCE(jsonb_agg(option_id ORDER BY option_id) FILTER (WHERE status<>'active'),'[]'::jsonb)),COALESCE(jsonb_agg(to_jsonb(c) ORDER BY option_id),'[]'::jsonb),auth.uid(),p_reason,p_rollback FROM public.option_catalog c RETURNING version INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.publish_option_policy(text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.publish_option_policy(text,bigint) TO service_role;

CREATE FUNCTION public.update_setting(p_key text,p_new_value jsonb,p_expected_version integer,p_reason text,p_override_subscribers boolean DEFAULT false,p_rollback_from bigint DEFAULT NULL) RETURNS public.app_settings LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.app_settings; other_key text; other_value jsonb; subscriber_count integer;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 PERFORM pg_advisory_xact_lock(7061001);
 SELECT * INTO s FROM public.app_settings WHERE key=p_key FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_setting'; END IF;
 IF s.version<>p_expected_version THEN RAISE EXCEPTION 'setting_version_conflict' USING ERRCODE='40001'; END IF;
 IF COALESCE((s.constraints->>'read_only')::boolean,false) THEN RAISE EXCEPTION 'guided_or_readonly_setting'; END IF;
 IF p_rollback_from IS NOT NULL THEN
  IF s.audit_only THEN RAISE EXCEPTION 'audit_only_no_rollback'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.app_settings_history WHERE id=p_rollback_from AND key=p_key AND old_value=p_new_value) THEN RAISE EXCEPTION 'invalid_rollback'; END IF;
 END IF;
 PERFORM public.validate_setting_value(s.value_type,p_new_value,s.constraints);
 IF p_key IN ('offers.menu_pass.enabled','offers.subscription.enabled') AND p_new_value='false'::jsonb THEN
  other_key:=CASE WHEN p_key='offers.menu_pass.enabled' THEN 'offers.subscription.enabled' ELSE 'offers.menu_pass.enabled' END;
  SELECT value INTO other_value FROM public.app_settings WHERE key=other_key;
  IF other_value IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'at_least_one_offer_required'; END IF;
  IF p_key='offers.subscription.enabled' THEN
   SELECT count(*) INTO subscriber_count FROM public.subscriptions WHERE status::text IN ('active','trialing') AND tier::text<>'free';
   IF subscriber_count>0 AND NOT p_override_subscribers THEN RAISE EXCEPTION 'active_subscribers_require_override: %',subscriber_count; END IF;
  END IF;
 END IF;
 PERFORM set_config('eatae.change_reason',p_reason,true);
 PERFORM set_config('eatae.rollback_from',COALESCE(p_rollback_from::text,''),true);
 UPDATE public.app_settings SET value=p_new_value,version=version+1,updated_by=auth.uid(),updated_at=now() WHERE key=p_key RETURNING * INTO s;
 IF p_key='options.free_max_preferences' THEN PERFORM public.publish_option_policy(p_reason); END IF;
 RETURN s;
END $$;
REVOKE ALL ON FUNCTION public.update_setting(text,jsonb,integer,text,boolean,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_setting(text,jsonb,integer,text,boolean,bigint) TO authenticated,service_role;

CREATE FUNCTION public.rollback_setting(p_history_id bigint,p_expected_version integer,p_reason text) RETURNS public.app_settings LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE h public.app_settings_history;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.app_settings_history WHERE id=p_history_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_history'; END IF;
 RETURN public.update_setting(h.key,h.old_value,p_expected_version,p_reason,false,h.id);
END $$;
REVOKE ALL ON FUNCTION public.rollback_setting(bigint,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rollback_setting(bigint,integer,text) TO authenticated,service_role;

CREATE FUNCTION public.update_option(p_option_id text,p_tier text,p_status text,p_expected_version bigint,p_reason text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE current_version bigint;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 PERFORM pg_advisory_xact_lock(7061001);
 SELECT max(version) INTO current_version FROM public.option_policy_versions;
 IF current_version IS DISTINCT FROM p_expected_version THEN RAISE EXCEPTION 'option_version_conflict' USING ERRCODE='40001'; END IF;
 UPDATE public.option_catalog SET tier_required=p_tier,status=p_status,updated_by=auth.uid(),updated_at=now() WHERE option_id=p_option_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_option'; END IF;
 RETURN public.publish_option_policy(p_reason);
END $$;
REVOKE ALL ON FUNCTION public.update_option(text,text,text,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_option(text,text,text,bigint,text) TO authenticated,service_role;

CREATE FUNCTION public.rollback_option_policy(p_version bigint,p_expected_version bigint,p_reason text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE snap jsonb; entry jsonb; current_version bigint; cap integer; s public.app_settings;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 PERFORM pg_advisory_xact_lock(7061001);
 SELECT max(version) INTO current_version FROM public.option_policy_versions;
 IF current_version IS DISTINCT FROM p_expected_version THEN RAISE EXCEPTION 'option_version_conflict' USING ERRCODE='40001'; END IF;
 SELECT catalog_snapshot,(policy->>'freeMaxPrefs')::integer INTO snap,cap FROM public.option_policy_versions WHERE version=p_version;
 IF snap IS NULL THEN RAISE EXCEPTION 'unknown_policy_version'; END IF;
 FOR entry IN SELECT * FROM jsonb_array_elements(snap) LOOP
  UPDATE public.option_catalog SET tier_required=entry->>'tier_required',status=entry->>'status',updated_by=auth.uid(),updated_at=now() WHERE option_id=entry->>'option_id';
 END LOOP;
 SELECT * INTO s FROM public.app_settings WHERE key='options.free_max_preferences';
 PERFORM set_config('eatae.change_reason',p_reason,true);
 PERFORM set_config('eatae.rollback_from','',true);
 UPDATE public.app_settings SET value=to_jsonb(cap),version=version+1,updated_by=auth.uid(),updated_at=now() WHERE key=s.key AND value<>to_jsonb(cap);
 RETURN public.publish_option_policy(p_reason,p_version);
END $$;
REVOKE ALL ON FUNCTION public.rollback_option_policy(bigint,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rollback_option_policy(bigint,bigint,text) TO authenticated,service_role;

CREATE FUNCTION public.emit_menu_event(p_event_type text,p_user_id uuid,p_menu_id uuid,p_props jsonb,p_app_version text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result uuid;
BEGIN
 IF p_event_type NOT IN ('menu_generated','menu_generation_failed','pdf_exported','export_failed','export_overflow','share_created','menu_cloned','checkout_started','purchase_completed','subscription_started','subscription_canceled','refund_issued') THEN RAISE EXCEPTION 'invalid_server_event'; END IF;
 IF jsonb_typeof(p_props)<>'object' OR pg_column_size(p_props)>8192 THEN RAISE EXCEPTION 'invalid_event_props'; END IF;
 IF p_props - ARRAY['generator_version','model','settings_version','option_policy_version','input_hash','latency_ms','language','dish_count','reason_code','request_id','purchase_id','export_type','amount_cents','currency']<>'{}'::jsonb THEN RAISE EXCEPTION 'event_props_not_allowlisted'; END IF;
 INSERT INTO public.menu_events(event_type,user_id,menu_id,props,app_version,source) VALUES(p_event_type,p_user_id,p_menu_id,p_props,p_app_version,'server') RETURNING id INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.emit_menu_event(text,uuid,uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.emit_menu_event(text,uuid,uuid,jsonb,text) TO service_role;

CREATE FUNCTION public.stamp_menu_foundation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE settings_hash text; policy_version bigint;
BEGIN
 SELECT md5(string_agg(key||':'||version::text,',' ORDER BY key)) INTO settings_hash FROM public.app_settings;
 SELECT max(version) INTO policy_version FROM public.option_policy_versions;
 NEW.generation_meta:=jsonb_build_object('generator_version','legacy-menu-v1','model','google/gemini-2.5-flash','settings_version',settings_hash,'option_policy_version',policy_version,'input_hash',md5(NEW.input_data::text),'language',NEW.input_data->>'language','latency_ms',NULL,'stamp_source','persistence');
 RETURN NEW;
END $$;
CREATE TRIGGER stamp_menu_foundation BEFORE INSERT ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.stamp_menu_foundation();
REVOKE ALL ON FUNCTION public.stamp_menu_foundation() FROM PUBLIC,anon,authenticated;
COMMENT ON COLUMN public.saved_menus.generation_meta IS 'Phase 1 trusted persistence-time provenance; generation-time latency and versions supplied by service orchestration in Phase 3. Existing rows intentionally remain unstamped.';