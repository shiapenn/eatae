-- ## Modification Guide: production atomic RPC, disposable fixtures, rollback only.
BEGIN;
DO $$
DECLARE allowed boolean; i integer; scope text; cap integer;
BEGIN
  FOR scope, cap IN SELECT * FROM (VALUES
    ('checkout-user',30), ('checkout-ip',300),
    ('verification-user',60), ('verification-ip',600)
  ) AS limits(scope,cap) LOOP
    FOR i IN 1..cap LOOP
      SELECT r.allowed INTO allowed FROM public.check_rate_limit('test-billing:'||scope,600,cap) r;
      IF allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: normal billing requests below % cap',scope; END IF;
    END LOOP;
    SELECT r.allowed INTO allowed FROM public.check_rate_limit('test-billing:'||scope,600,cap) r;
    IF allowed IS DISTINCT FROM false THEN RAISE EXCEPTION 'FAIL: % burst cap',scope; END IF;
    RAISE NOTICE 'PASS: billing % allows exactly % requests then rejects burst',scope,cap;
  END LOOP;
  IF has_function_privilege('anon','public.check_rate_limit(text,integer,integer)','EXECUTE') OR
     has_function_privilege('authenticated','public.check_rate_limit(text,integer,integer)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: clients can alter billing rate counters';
  END IF;
  RAISE NOTICE 'PASS: billing counters remain service-only';
END $$;
ROLLBACK;