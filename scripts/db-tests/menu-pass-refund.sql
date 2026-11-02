-- ## Modification Guide: disposable, rolled-back Menu Pass refund date/amount fixtures only.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;
INSERT INTO auth.users(id,email) VALUES ('aa000000-0000-4000-8000-000000000031','refund-date@example.test');
INSERT INTO menu_purchases(user_id,provider_session_id,amount_cents,status) VALUES
('aa000000-0000-4000-8000-000000000031','refund-date-new',299,'paid'),
('aa000000-0000-4000-8000-000000000031','refund-date-legacy',299,'refunded');
SELECT t.ok((SELECT refunded_at IS NULL AND refunded_amount_cents IS NULL FROM menu_purchases WHERE provider_session_id='refund-date-legacy'),'legacy refund has no invented date or amount');
SET ROLE service_role;
UPDATE menu_purchases SET status='refunded',refunded_amount_cents=99,refunded_at='2026-11-02T05:00:00Z' WHERE provider_session_id='refund-date-new';
SELECT t.ok((SELECT status='refunded' AND refunded_amount_cents=99 AND refunded_at='2026-11-02T05:00:00Z' FROM menu_purchases WHERE provider_session_id='refund-date-new'),'new partial refund stores exact 99 cents and event time');
UPDATE menu_purchases SET status='refunded',refunded_amount_cents=99,refunded_at='2026-11-02T05:00:00Z' WHERE provider_session_id='refund-date-new';
SELECT t.ok((SELECT count(*)=1 AND max(refunded_amount_cents)=99 AND max(refunded_at)='2026-11-02T05:00:00Z' FROM menu_purchases WHERE provider_session_id='refund-date-new'),'duplicate refund is idempotent');
UPDATE menu_purchases SET refunded_amount_cents=299,refunded_at='2026-11-02T06:00:00Z' WHERE provider_session_id='refund-date-new';
SELECT t.ok((SELECT refunded_amount_cents=299 AND refunded_at='2026-11-02T06:00:00Z' FROM menu_purchases WHERE provider_session_id='refund-date-new'),'second partial completion stores cumulative full amount and latest date');
UPDATE menu_purchases SET refunded_amount_cents=99,refunded_at='2026-11-02T05:00:00Z' WHERE provider_session_id='refund-date-new';
SELECT t.ok((SELECT refunded_amount_cents=299 AND refunded_at='2026-11-02T06:00:00Z' FROM menu_purchases WHERE provider_session_id='refund-date-new'),'out-of-order replay cannot regress amount or date');
UPDATE menu_purchases SET refunded_amount_cents=NULL,refunded_at=NULL WHERE provider_session_id='refund-date-new';
SELECT t.ok((SELECT refunded_amount_cents=299 AND refunded_at='2026-11-02T06:00:00Z' FROM menu_purchases WHERE provider_session_id='refund-date-new'),'missing facts cannot clear known amount or date');
DO $$ BEGIN
  UPDATE menu_purchases SET refunded_amount_cents=300 WHERE provider_session_id='refund-date-new';
  RAISE EXCEPTION 'FAIL: invalid amount accepted';
EXCEPTION WHEN SQLSTATE '22023' THEN RAISE NOTICE 'PASS: refund amount cannot exceed 299 paid cents'; END $$;
RESET ROLE;
SELECT t.ok(NOT has_function_privilege('anon','preserve_menu_pass_refund_facts()','EXECUTE') AND NOT has_function_privilege('authenticated','preserve_menu_pass_refund_facts()','EXECUTE'),'clients cannot execute refund fact trigger');
SELECT t.ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='preserve_menu_pass_refund_facts()'::regprocedure),'refund fact trigger is invoker, no privilege bypass');
ROLLBACK;