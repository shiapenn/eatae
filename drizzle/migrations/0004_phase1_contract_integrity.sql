REVOKE UPDATE,DELETE,TRUNCATE ON public.app_settings,public.option_catalog FROM service_role;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.app_settings_history FROM service_role;
REVOKE UPDATE,DELETE,TRUNCATE ON public.option_policy_versions FROM service_role;
REVOKE INSERT,UPDATE,TRUNCATE ON public.menu_events FROM service_role;
CREATE TRIGGER settings_history_no_truncate BEFORE TRUNCATE ON public.app_settings_history FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_mutation();
CREATE TRIGGER option_policy_no_truncate BEFORE TRUNCATE ON public.option_policy_versions FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_mutation();

CREATE FUNCTION public.validate_setting_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM public.validate_setting_value(NEW.value_type,NEW.value,NEW.constraints);
 IF TG_OP='UPDATE' THEN
  IF NEW.version IS DISTINCT FROM OLD.version+1 THEN RAISE EXCEPTION 'setting_version_conflict' USING ERRCODE='40001'; END IF;
  IF COALESCE((OLD.constraints->>'read_only')::boolean,false) THEN RAISE EXCEPTION 'guided_or_readonly_setting'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER settings_contract BEFORE INSERT OR UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.validate_setting_mutation();
REVOKE ALL ON FUNCTION public.validate_setting_mutation() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.update_setting(p_key text,p_new_value jsonb,p_expected_version integer,p_reason text,p_override_subscribers boolean DEFAULT false,p_rollback_from bigint DEFAULT NULL) RETURNS public.app_settings LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.app_settings; other_key text; other_value jsonb; subscriber_count integer;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 PERFORM pg_advisory_xact_lock(7061001);
 SELECT * INTO s FROM public.app_settings WHERE key=p_key FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_setting'; END IF;
 IF s.version IS DISTINCT FROM p_expected_version THEN RAISE EXCEPTION 'setting_version_conflict' USING ERRCODE='40001'; END IF;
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
   IF subscriber_count>0 AND NOT COALESCE(p_override_subscribers,false) THEN RAISE EXCEPTION 'active_subscribers_require_override: %',subscriber_count; END IF;
  END IF;
 END IF;
 PERFORM set_config('eatae.change_reason',p_reason,true);
 PERFORM set_config('eatae.rollback_from',COALESCE(p_rollback_from::text,''),true);
 UPDATE public.app_settings SET value=p_new_value,version=version+1,updated_by=auth.uid(),updated_at=now() WHERE key=p_key RETURNING * INTO s;
 IF p_key='options.free_max_preferences' THEN PERFORM public.publish_option_policy(p_reason); END IF;
 RETURN s;
END $$;

CREATE OR REPLACE FUNCTION public.update_option(p_option_id text,p_tier text,p_status text,p_expected_version bigint,p_reason text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE current_version bigint;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 IF p_tier IS NULL OR p_tier NOT IN ('free','subscription') OR p_status IS NULL OR p_status NOT IN ('active','hidden','retired') THEN RAISE EXCEPTION 'invalid_option_values'; END IF;
 PERFORM pg_advisory_xact_lock(7061001);
 SELECT max(version) INTO current_version FROM public.option_policy_versions;
 IF current_version IS DISTINCT FROM p_expected_version THEN RAISE EXCEPTION 'option_version_conflict' USING ERRCODE='40001'; END IF;
 UPDATE public.option_catalog SET tier_required=p_tier,status=p_status,updated_by=auth.uid(),updated_at=now() WHERE option_id=p_option_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_option'; END IF;
 RETURN public.publish_option_policy(p_reason);
END $$;

CREATE OR REPLACE FUNCTION public.rollback_option_policy(p_version bigint,p_expected_version bigint,p_reason text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE snap jsonb; entry jsonb; current_version bigint; cap integer; s public.app_settings;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 PERFORM pg_advisory_xact_lock(7061001);
 SELECT max(version) INTO current_version FROM public.option_policy_versions;
 IF current_version IS DISTINCT FROM p_expected_version THEN RAISE EXCEPTION 'option_version_conflict' USING ERRCODE='40001'; END IF;
 SELECT catalog_snapshot,(policy->>'freeMaxPrefs')::integer INTO snap,cap FROM public.option_policy_versions WHERE version=p_version;
 IF snap IS NULL THEN RAISE EXCEPTION 'unknown_policy_version'; END IF;
 IF (SELECT array_agg(option_id ORDER BY option_id) FROM public.option_catalog) IS DISTINCT FROM (SELECT array_agg(x->>'option_id' ORDER BY x->>'option_id') FROM jsonb_array_elements(snap) x) THEN RAISE EXCEPTION 'incompatible_catalog_snapshot'; END IF;
 SELECT * INTO s FROM public.app_settings WHERE key='options.free_max_preferences' FOR UPDATE;
 IF NOT FOUND OR COALESCE((s.constraints->>'read_only')::boolean,false) THEN RAISE EXCEPTION 'option_settings_unavailable'; END IF;
 PERFORM public.validate_setting_value(s.value_type,to_jsonb(cap),s.constraints);
 FOR entry IN SELECT * FROM jsonb_array_elements(snap) LOOP
  UPDATE public.option_catalog SET tier_required=entry->>'tier_required',status=entry->>'status',updated_by=auth.uid(),updated_at=now() WHERE option_id=entry->>'option_id';
 END LOOP;
 PERFORM set_config('eatae.change_reason',p_reason,true);
 PERFORM set_config('eatae.rollback_from','',true);
 UPDATE public.app_settings SET value=to_jsonb(cap),version=version+1,updated_by=auth.uid(),updated_at=now() WHERE key=s.key AND value<>to_jsonb(cap);
 RETURN public.publish_option_policy(p_reason,p_version);
END $$;

CREATE OR REPLACE FUNCTION public.validate_menu_event_metadata() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE pair record;
BEGIN
 IF NEW.source IS DISTINCT FROM 'server' OR NEW.event_type NOT IN ('menu_generated','menu_generation_failed','pdf_exported','export_failed','export_overflow','share_created','menu_cloned','checkout_started','purchase_completed','subscription_started','subscription_canceled','refund_issued') THEN RAISE EXCEPTION 'invalid_server_event'; END IF;
 IF jsonb_typeof(NEW.props)<>'object' OR pg_column_size(NEW.props)>8192 OR NEW.props - ARRAY['generator_version','model','settings_version','option_policy_version','input_hash','latency_ms','language','dish_count','reason_code','request_id','purchase_id','export_type','amount_cents','currency']<>'{}'::jsonb THEN RAISE EXCEPTION 'invalid_event_props'; END IF;
 FOR pair IN SELECT * FROM jsonb_each(NEW.props) LOOP
  IF jsonb_typeof(pair.value) NOT IN ('string','number','null','boolean') THEN RAISE EXCEPTION 'event_props_must_be_scalar'; END IF;
  IF jsonb_typeof(pair.value)='string' AND length(pair.value#>>'{}')>256 THEN RAISE EXCEPTION 'event_prop_too_long'; END IF;
  IF pair.key IN ('latency_ms','dish_count','amount_cents','option_policy_version') AND pair.value<>'null'::jsonb THEN
   IF jsonb_typeof(pair.value)<>'number' THEN RAISE EXCEPTION 'event_prop_expected_integer'; END IF;
   IF (pair.value#>>'{}')::numeric<0 OR (pair.value#>>'{}')::numeric<>trunc((pair.value#>>'{}')::numeric) THEN RAISE EXCEPTION 'event_prop_expected_nonnegative_integer'; END IF;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;

CREATE FUNCTION public.protect_menu_provenance() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.generation_meta IS DISTINCT FROM OLD.generation_meta THEN RAISE EXCEPTION 'generation_metadata_is_immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER menu_provenance_immutable BEFORE UPDATE ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.protect_menu_provenance();
REVOKE ALL ON FUNCTION public.protect_menu_provenance() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.stamp_menu_foundation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE settings_hash text; policy_version bigint;
BEGIN
 SELECT md5(string_agg(key||':'||version::text,',' ORDER BY key)) INTO settings_hash FROM public.app_settings;
 SELECT max(version) INTO policy_version FROM public.option_policy_versions;
 NEW.generation_meta:=jsonb_build_object('generator_version',NULL,'model',NULL,'settings_version',NULL,'option_policy_version',NULL,'input_hash',md5(NEW.input_data::text),'language',NEW.input_data->>'language','latency_ms',NULL,'stamp_source','persistence','persistence_settings_version',settings_hash,'persistence_option_policy_version',policy_version);
 RETURN NEW;
END $$;
COMMENT ON COLUMN public.saved_menus.generation_meta IS 'Immutable trusted persistence stamp only; actual generation model, versions and latency remain null until generation-boundary orchestration is implemented in Phase 3. Existing rows remain unstamped.';