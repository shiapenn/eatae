-- ## Modification Guide: disposable-only rollback tests for service settings access.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
CREATE FUNCTION t.missing_rejected() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN PERFORM public.get_stripe_billing_config();
 EXCEPTION WHEN SQLSTATE 'P0001' THEN
  IF SQLERRM='stripe_settings_unavailable' THEN RAISE NOTICE 'PASS: missing settings fail closed'; RETURN; END IF;
  RAISE;
 END;
 RAISE EXCEPTION 'FAIL: missing settings unexpectedly allowed';
END $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;
SELECT t.ok(NOT has_function_privilege('authenticated','get_stripe_billing_config()','EXECUTE') AND NOT has_function_privilege('anon','get_stripe_billing_config()','EXECUTE'),'billing identifiers cannot be read through the RPC by clients');
SET ROLE service_role;
SELECT t.ok((SELECT count(*)=8 FROM jsonb_object_keys(get_stripe_billing_config())),'service billing reader returns exactly eight required settings');
SELECT t.ok(get_stripe_billing_config()->'subscription.home_chef.monthly_price_id'=(SELECT value FROM app_settings WHERE key='subscription.home_chef.monthly_price_id'),'billing reader preserves the configured sandbox value');
RESET ROLE;
DELETE FROM app_settings WHERE key='subscription.home_chef.monthly_price_id';
SET ROLE service_role;
SELECT t.missing_rejected();
RESET ROLE;
ROLLBACK;