CREATE OR REPLACE FUNCTION public.validate_setting_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 PERFORM public.validate_setting_value(NEW.value_type,NEW.value,NEW.constraints);
 IF TG_OP='UPDATE' THEN
  IF NEW.version IS DISTINCT FROM OLD.version+1 THEN RAISE EXCEPTION 'setting_version_conflict' USING ERRCODE='PT409'; END IF;
  -- Read-only settings change only through the guided price sync, which names the exact key it may write.
  IF COALESCE((OLD.constraints->>'read_only')::boolean,false)
     AND current_setting('eatae.guided_sync_keys',true) IS DISTINCT FROM NULL
     AND OLD.key = ANY(string_to_array(current_setting('eatae.guided_sync_keys',true),','))
     AND OLD.key ~ '^subscription\.(home_chef|pro_host)\.(monthly|annual)_price_(id|cents)$' THEN
   RETURN NEW;
  END IF;
  IF COALESCE((OLD.constraints->>'read_only')::boolean,false) THEN RAISE EXCEPTION 'guided_or_readonly_setting'; END IF;
 END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.sync_subscription_price(p_tier text, p_cycle text, p_new_price_cents integer, p_new_price_id text, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_price_key text; v_cents_key text;
BEGIN
 IF p_tier NOT IN ('home_chef','pro_host') THEN RAISE EXCEPTION 'invalid_tier' USING ERRCODE='22023'; END IF;
 IF p_cycle NOT IN ('monthly','annual') THEN RAISE EXCEPTION 'invalid_billing_cycle' USING ERRCODE='22023'; END IF;
 IF p_new_price_cents IS NULL OR p_new_price_cents < 1 OR p_new_price_cents > 100000 THEN RAISE EXCEPTION 'invalid_price_cents' USING ERRCODE='22023'; END IF;
 IF p_new_price_id IS NULL OR p_new_price_id !~ '^price_[A-Za-z0-9]+$' THEN RAISE EXCEPTION 'invalid_price_id' USING ERRCODE='22023'; END IF;
 IF length(trim(COALESCE(p_reason,''))) < 3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 v_price_key := 'subscription.'||p_tier||'.'||p_cycle||'_price_id';
 v_cents_key := 'subscription.'||p_tier||'.'||p_cycle||'_price_cents';
 PERFORM pg_advisory_xact_lock(7061001);
 IF (SELECT count(*) FROM public.app_settings WHERE key IN (v_price_key, v_cents_key)) <> 2 THEN
  RAISE EXCEPTION 'unknown_setting';
 END IF;
 PERFORM 1 FROM public.app_settings WHERE key IN (v_price_key, v_cents_key) FOR UPDATE;
 PERFORM set_config('eatae.change_reason', p_reason, true);
 PERFORM set_config('eatae.rollback_from', '', true);
 PERFORM set_config('eatae.guided_sync_keys', v_price_key||','||v_cents_key, true);
 UPDATE public.app_settings SET value=to_jsonb(p_new_price_id), version=version+1, updated_at=now()
  WHERE key=v_price_key AND value IS DISTINCT FROM to_jsonb(p_new_price_id);
 UPDATE public.app_settings SET value=to_jsonb(p_new_price_cents), version=version+1, updated_at=now()
  WHERE key=v_cents_key AND value IS DISTINCT FROM to_jsonb(p_new_price_cents);
 PERFORM set_config('eatae.guided_sync_keys', '', true);
 RETURN jsonb_build_object('priceId', p_new_price_id, 'priceCents', p_new_price_cents);
END $$;

REVOKE ALL ON FUNCTION public.sync_subscription_price(text,text,integer,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_subscription_price(text,text,integer,text,text) TO service_role;