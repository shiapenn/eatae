-- ## Modification Guide
-- Run only against disposable replay; all fixtures and mutations roll back.
-- Weekly PDF credit and export-log row are one transaction: a forced log failure
-- must leave the credit counter and the log unchanged; replays never double-charge.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
CREATE FUNCTION t.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('ee000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION t.pdfs(n int) RETURNS int LANGUAGE sql AS $$ SELECT COALESCE((SELECT weekly_pdfs FROM public.usage_counters WHERE user_id=t.u(n)),0) $$;
CREATE FUNCTION t.logs(n int) RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM public.pdf_export_log WHERE user_id=t.u(n) $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;
INSERT INTO auth.users(id,email) SELECT t.u(n), 'credit-'||n||'@example.test' FROM generate_series(1,3) n;
SELECT public.ensure_account_rows_for(t.u(n)) FROM generate_series(1,3) n;
UPDATE public.subscriptions SET tier='home_chef', status='active', current_period_end=now()+interval '20 days' WHERE user_id IN (t.u(1),t.u(2));
UPDATE public.usage_counters SET weekly_pdfs=0, week_start_date=date_trunc('week',now() AT TIME ZONE 'UTC')::date WHERE user_id IN (t.u(1),t.u(2),t.u(3));

SET ROLE service_role;
SELECT t.ok((SELECT allowed AND logged AND used=1 FROM public.use_pdf_export_for(t.u(1),t.u(101),false,'test:ok-1',true)),'subscriber export uses one credit and writes one log row');
SELECT t.ok(t.pdfs(1)=1 AND t.logs(1)=1,'credit and log are both recorded');
SELECT t.ok((SELECT allowed AND NOT logged FROM public.use_pdf_export_for(t.u(1),t.u(101),false,'test:ok-1',true)),'replaying the same export key is accepted without a second write');
SELECT t.ok(t.pdfs(1)=1 AND t.logs(1)=1,'replay never consumes a second credit or adds a log row');
RESET ROLE;

-- Force the log write to fail after the credit was taken (test-only trigger, rolled back).
CREATE FUNCTION t.fail_log() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced_log_failure'; END $$;
CREATE TRIGGER t_fail_log BEFORE INSERT ON public.pdf_export_log FOR EACH ROW EXECUTE FUNCTION t.fail_log();
SET ROLE service_role;
DO $$ BEGIN
  PERFORM * FROM public.use_pdf_export_for(t.u(2),t.u(201),false,'test:fail-2',true);
  RAISE EXCEPTION 'FAIL: export use succeeded although the log write failed';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  RAISE NOTICE 'PASS: a failed log write makes the export use fail';
END $$;
SELECT t.ok(t.pdfs(2)=0,'failed log write: the weekly PDF credit is not consumed');
SELECT t.ok(t.logs(2)=0,'failed log write: the export is not counted');
RESET ROLE;
DROP TRIGGER t_fail_log ON public.pdf_export_log;

SET ROLE service_role;
SELECT t.ok((SELECT allowed AND logged FROM public.use_pdf_export_for(t.u(2),t.u(201),false,'test:fail-2',true)) AND t.pdfs(2)=1 AND t.logs(2)=1,'retry after the failure uses exactly one credit');
UPDATE public.usage_counters SET weekly_pdfs=10 WHERE user_id=t.u(1);
SELECT t.ok((SELECT NOT allowed AND NOT logged AND quota=10 FROM public.use_pdf_export_for(t.u(1),t.u(101),false,'test:over-1',true)) AND t.logs(1)=1,'quota exhausted: denied and nothing logged');
SELECT t.ok((SELECT allowed AND logged FROM public.use_pdf_export_for(t.u(3),t.u(301),true,'test:pass-3',false)) AND t.pdfs(3)=0 AND t.logs(3)=1,'Menu Pass export logs without using a weekly credit');
SELECT t.ok((SELECT menu_pass_at_export FROM public.pdf_export_log WHERE export_key='test:pass-3'),'Menu Pass flag is stored on the log row');
DO $$ BEGIN
  PERFORM * FROM public.use_pdf_export_for(t.u(3),t.u(301),true,NULL,false);
  RAISE EXCEPTION 'FAIL: missing export key accepted';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'PASS: missing export key is rejected';
END $$;
RESET ROLE;
SELECT t.ok(NOT has_function_privilege('authenticated','public.use_pdf_export_for(uuid,uuid,boolean,text,boolean)','EXECUTE') AND NOT has_function_privilege('anon','public.use_pdf_export_for(uuid,uuid,boolean,text,boolean)','EXECUTE'),'clients cannot call the export-use writer');
ROLLBACK;
