-- Phase 7: Operations Console Completion
-- 1. Admin read policies for menu_purchases and export_jobs
CREATE POLICY purchase_admin_read ON public.menu_purchases
  FOR SELECT TO authenticated
  USING (public.has_role('admin'));

CREATE POLICY export_jobs_admin_read ON public.export_jobs
  FOR SELECT TO authenticated
  USING (public.has_role('admin'));

-- 2. Allow guided update of read-only settings when session flag eatae.guided_sync = 'on'
CREATE OR REPLACE FUNCTION public.validate_setting_mutation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.validate_setting_value(NEW.value_type,NEW.value,NEW.constraints);
 IF TG_OP='UPDATE' THEN
  IF NEW.version IS DISTINCT FROM OLD.version+1 THEN RAISE EXCEPTION 'setting_version_conflict' USING ERRCODE='PT409'; END IF;
  IF COALESCE((OLD.constraints->>'read_only')::boolean,false) AND current_setting('eatae.guided_sync', true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'guided_or_readonly_setting'; END IF;
 END IF;
 RETURN NEW;
END $$;

-- 3. Guided subscription price sync RPC
CREATE OR REPLACE FUNCTION public.sync_subscription_price(
  p_tier text,
  p_cycle text,
  p_new_price_cents integer,
  p_new_price_id text,
  p_reason text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cents_key text;
  v_id_key text;
  v_cents_setting public.app_settings;
  v_id_setting public.app_settings;
BEGIN
  IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
  IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
  IF p_tier NOT IN ('home_chef', 'pro_host') OR p_cycle NOT IN ('monthly', 'annual') THEN
    RAISE EXCEPTION 'invalid_tier_or_cycle';
  END IF;
  IF p_new_price_cents IS NULL OR p_new_price_cents <= 0 OR p_new_price_cents > 1000000 THEN
    RAISE EXCEPTION 'invalid_price_cents';
  END IF;
  IF length(trim(COALESCE(p_new_price_id, '')))<3 THEN
    RAISE EXCEPTION 'invalid_price_id';
  END IF;

  v_cents_key := 'subscription.' || p_tier || '.' || p_cycle || '_price_cents';
  v_id_key := 'subscription.' || p_tier || '.' || p_cycle || '_price_id';

  PERFORM pg_advisory_xact_lock(7061001);

  SELECT * INTO v_cents_setting FROM public.app_settings WHERE key = v_cents_key FOR UPDATE;
  SELECT * INTO v_id_setting FROM public.app_settings WHERE key = v_id_key FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'setting_not_found'; END IF;

  PERFORM set_config('eatae.guided_sync', 'on', true);
  PERFORM set_config('eatae.change_reason', p_reason, true);
  PERFORM set_config('eatae.rollback_from', '', true);

  UPDATE public.app_settings
  SET value = to_jsonb(p_new_price_cents), version = version + 1, updated_by = auth.uid(), updated_at = now()
  WHERE key = v_cents_key;

  UPDATE public.app_settings
  SET value = to_jsonb(p_new_price_id), version = version + 1, updated_by = auth.uid(), updated_at = now()
  WHERE key = v_id_key;
END $$;

REVOKE ALL ON FUNCTION public.sync_subscription_price(text,text,integer,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sync_subscription_price(text,text,integer,text,text) TO authenticated,service_role;
