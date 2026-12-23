-- phase10-v1: all eight current test identifiers are already seeded in app_settings.
-- Preserve operator values; no INSERT/UPDATE or live-mode change.
CREATE OR REPLACE FUNCTION public.get_stripe_billing_config()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE result jsonb; valid_count integer;
BEGIN
 SELECT count(*)::integer,jsonb_object_agg(key,value) INTO valid_count,result
 FROM public.app_settings
 WHERE key IN (
  'subscription.home_chef.monthly_price_id','subscription.home_chef.annual_price_id',
  'subscription.home_chef.monthly_product_id','subscription.home_chef.annual_product_id',
  'subscription.pro_host.monthly_price_id','subscription.pro_host.annual_price_id',
  'subscription.pro_host.monthly_product_id','subscription.pro_host.annual_product_id'
 ) AND value_type='ref' AND jsonb_typeof(value)='string' AND
 CASE WHEN key LIKE '%price_id' THEN (value#>>'{}') ~ '^price_[A-Za-z0-9]+$' ELSE (value#>>'{}') ~ '^prod_[A-Za-z0-9]+$' END;
 IF valid_count<>8 THEN RAISE EXCEPTION 'stripe_settings_unavailable'; END IF;
 RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.get_stripe_billing_config() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_stripe_billing_config() TO service_role,postgres;
COMMENT ON FUNCTION public.get_stripe_billing_config() IS 'phase10-v1: required settings-only Stripe identifiers; current sandbox settings preserved, missing or invalid keys fail closed. Service-only, no secret values returned.';