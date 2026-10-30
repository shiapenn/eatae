-- ## Modification Guide
-- Run only against disposable replay; all fixtures and mutations roll back.
-- Exact 48-hour expiry and original seven-day refund/dispute deadlines.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;
\set owner '''aa000000-0000-4000-8000-000000000001'''
INSERT INTO auth.users(id,email) VALUES (:owner,'retention-fixture@example.test');
INSERT INTO saved_menus(id,user_id,menu_name,carte_blanche_phrase,dining_date,diners,location,budget,currency,menu_data,input_data,status)
 SELECT ('bb000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,:owner,'Retention fixture','Retention fixture',current_date,2,'Shanghai',50,'CNY','{"dishes":[]}','{}','saved'
 FROM generate_series(1,6) n;
INSERT INTO menu_purchases(user_id,menu_id,provider_session_id,status,menu_title_snapshot,created_at)
 SELECT :owner,id,'retention-'||right(id::text,1),'paid','Retained receipt title',now() FROM saved_menus WHERE user_id=:owner;
UPDATE saved_menus SET status='deleted' WHERE user_id=:owner AND right(id::text,1)<>'3';
UPDATE saved_menus SET purge_at=deleted_at+interval '3 days' WHERE right(id::text,1)='4' AND user_id=:owner;
-- The existing partial unique index allows only one paid purchase; another paid
-- purchase is inserted atomically before the original refund is tested below.
UPDATE menu_purchases SET status='refunded' WHERE provider_session_id IN ('retention-1','retention-3','retention-4');
SELECT t.ok((SELECT purge_at=deleted_at+interval '7 days' FROM saved_menus WHERE user_id=:owner AND right(id::text,1)='1'),'refund shortens deleted menu to exactly seven days from deletion');
UPDATE menu_purchases SET status='disputed' WHERE provider_session_id='retention-2';
SELECT t.ok((SELECT purge_at=deleted_at+interval '7 days' FROM saved_menus WHERE user_id=:owner AND right(id::text,1)='2'),'dispute shortens deleted menu to exactly seven days from deletion');
SELECT t.ok((SELECT status='saved' AND deleted_at IS NULL AND purge_at IS NULL FROM saved_menus WHERE user_id=:owner AND right(id::text,1)='3'),'refund leaves saved menu lifecycle unchanged');
SELECT t.ok((SELECT purge_at=deleted_at+interval '3 days' FROM saved_menus WHERE user_id=:owner AND right(id::text,1)='4'),'refund never extends an earlier purge deadline');
UPDATE menu_purchases SET status='refunded' WHERE provider_session_id='retention-1';
SELECT t.ok((SELECT purge_at=deleted_at+interval '7 days' FROM saved_menus WHERE user_id=:owner AND right(id::text,1)='1'),'repeated refund is idempotent');
-- A pending second purchase becomes paid after the first purchase is refunded;
-- repeating a different terminal transition must preserve the new paid basis.
INSERT INTO menu_purchases(user_id,menu_id,provider_session_id,status,menu_title_snapshot)
 SELECT :owner,menu_id,'retention-second-paid','paid','Second receipt' FROM menu_purchases WHERE provider_session_id='retention-1';
UPDATE saved_menus SET purge_at=deleted_at+interval '30 days' WHERE user_id=:owner AND right(id::text,1)='1';
UPDATE menu_purchases SET status='disputed' WHERE provider_session_id='retention-1';
SELECT t.ok((SELECT purge_at=deleted_at+interval '30 days' FROM saved_menus WHERE user_id=:owner AND right(id::text,1)='1'),'another paid purchase preserves thirty-day retention');
SELECT t.ok((SELECT count(*)=7 AND bool_and(menu_title_snapshot IS NOT NULL) FROM menu_purchases WHERE user_id=:owner),'refund/dispute keep all receipts and title snapshots');
INSERT INTO menu_purchases(user_id,provider_session_id,status,created_at) VALUES
 (:owner,'retention-stale','pending',now()-interval '48 hours 1 second'),
 (:owner,'retention-exact-boundary','pending',now()-interval '48 hours'),
 (:owner,'retention-recent','pending',now()-interval '47 hours'),
 (:owner,'retention-old-paid','paid',now()-interval '49 hours');
SELECT t.ok(NOT has_function_privilege('authenticated','expire_stale_pending_purchases()','EXECUTE') AND NOT has_function_privilege('anon','expire_stale_pending_purchases()','EXECUTE'),'pending expiry has no client or anonymous execution grant');
SELECT t.ok(has_function_privilege('service_role','expire_stale_pending_purchases()','EXECUTE'),'service may expire stale pending purchases');
SET ROLE service_role;
SELECT t.ok(expire_stale_pending_purchases()=1,'expiry changes exactly one purchase older than forty-eight hours');
SELECT t.ok((SELECT status='failed' FROM menu_purchases WHERE provider_session_id='retention-stale'),'stale pending becomes failed, receipt row retained');
SELECT t.ok((SELECT count(*)=2 FROM menu_purchases WHERE provider_session_id IN ('retention-exact-boundary','retention-recent') AND status='pending'),'recent and exact forty-eight-hour pending purchases survive');
SELECT t.ok((SELECT status='paid' FROM menu_purchases WHERE provider_session_id='retention-old-paid'),'old paid purchase never expires');
SELECT t.ok(expire_stale_pending_purchases()=0,'expiry is idempotent');
UPDATE menu_purchases SET status='paid' WHERE provider_session_id='retention-stale';
SELECT t.ok((SELECT status='paid' FROM menu_purchases WHERE provider_session_id='retention-stale'),'verified late completion can fulfill an expired pending receipt');
RESET ROLE;
SELECT t.ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='shorten_deleted_menu_retention()'::regprocedure),'retention trigger remains invoker');
ROLLBACK;