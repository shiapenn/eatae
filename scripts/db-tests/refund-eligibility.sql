-- ## Modification Guide
-- Run only against disposable replay; all fixtures and mutations roll back.
-- Covers every row of section 6 of the refund-eligibility note, account deletion of
-- the export log, and owner/admin access to the shared eligibility function.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
CREATE FUNCTION t.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('cc000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION t.m(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('dd000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION t.d(days numeric) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$ SELECT '2026-01-01 00:00:00+00'::timestamptz + days * interval '1 day' $$;
CREATE FUNCTION t.export(u int, m int, at timestamptz, pass boolean) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.pdf_export_log(user_id,menu_id,created_at,menu_pass_at_export,export_key)
  VALUES (t.u(u), t.m(m), at, pass, 'fixture:'||gen_random_uuid()) $$;
CREATE FUNCTION t.sub(u int, at timestamptz) RETURNS jsonb LANGUAGE sql AS $$ SELECT public.refund_eligibility_for(t.u(u), at)->'subscription' $$;
CREATE FUNCTION t.pass(u int, m int, at timestamptz) RETURNS jsonb LANGUAGE sql AS $$
  SELECT x FROM jsonb_array_elements(public.refund_eligibility_for(t.u(u), at)->'menuPasses') x WHERE x->>'menuId' = t.m(m)::text $$;
CREATE FUNCTION t.menu(u int, m int) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.saved_menus(id,user_id,menu_name,carte_blanche_phrase,dining_date,diners,location,budget,currency,menu_data,input_data,status)
  VALUES (t.m(m),t.u(u),'Refund fixture '||m,'Refund fixture '||m,current_date,2,'Shanghai',50,'CNY','{"dishes":[]}','{}','saved') $$;
CREATE FUNCTION t.paid_pass(u int, m int, at timestamptz, during boolean) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.menu_purchases(user_id,menu_id,provider_session_id,provider_payment_ref,status,menu_title_snapshot,purchased_at,had_active_subscription_at_purchase)
  VALUES (t.u(u),t.m(m),'refund-fixture-'||u||'-'||m,'pi_fixture_'||u||'_'||m,'paid','Refund fixture '||m,at,during) $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;
INSERT INTO auth.users(id,email) SELECT t.u(n), 'refund-'||n||'@example.test' FROM generate_series(1,20) n;

-- Subscription fixtures: monthly cycle of 31 days unless stated.
SELECT public.record_subscription_start(t.u(n),'sub_fixture_'||n,t.d(0),t.d(0),t.d(31)) FROM generate_series(1,4) n;
SELECT t.ok((SELECT (t.sub(1,t.d(24))->>'eligible')::boolean AND (t.sub(1,t.d(24))->>'exportsCounted')::int=0 AND (t.sub(1,t.d(24))->>'daysSinceStart')::int=24),'new subscription, 0 exports, day 24: eligible');
SELECT t.export(2,201,t.d(3),false);
SELECT t.ok((SELECT NOT (t.sub(2,t.d(24))->>'eligible')::boolean AND (t.sub(2,t.d(24))->>'exportsCounted')::int=1 AND t.sub(2,t.d(24))->>'reason'='exports_used'),'one export of a non-Menu-Pass menu, day 24: not eligible');
SELECT t.export(3,301,t.d(3),true); SELECT t.export(3,302,t.d(9),true);
SELECT t.ok((SELECT (t.sub(3,t.d(24))->>'eligible')::boolean AND (t.sub(3,t.d(24))->>'exportsCounted')::int=0),'only Menu Pass exports, day 24: eligible');
SELECT t.ok((SELECT NOT (t.sub(4,t.d(40))->>'eligible')::boolean AND t.sub(4,t.d(40))->>'reason'='renewal' AND NOT (t.sub(4,t.d(40))->>'inFirstCycle')::boolean),'0 exports in month 1, renewal, request in month 2: not eligible (renewal)');
SELECT t.ok(NOT public.record_subscription_start(t.u(4),'sub_fixture_4',t.d(31),t.d(31),t.d(62)),'renewal event never re-records the start');
SELECT t.ok((SELECT t.sub(4,t.d(40))->>'reason'='renewal'),'renewal stays not eligible after the renewal event');

-- Annual cycle isolates the 30-day window from renewal.
SELECT public.record_subscription_start(t.u(5),'sub_fixture_5',t.d(0),t.d(0),t.d(365));
SELECT t.ok((SELECT NOT (t.sub(5,t.d(31))->>'eligible')::boolean AND t.sub(5,t.d(31))->>'reason'='outside_30_days'),'0 exports, request on day 31: not eligible');
SELECT t.ok((SELECT (t.sub(5,t.d(30))->>'eligible')::boolean),'0 exports, request at exactly 30 days: eligible');

-- New subscription after cancel and period end.
SELECT public.record_subscription_start(t.u(n),'sub_fixture_old_'||n,t.d(0),t.d(0),t.d(31)) FROM generate_series(6,7) n;
SELECT t.export(n,601,t.d(5),false) FROM generate_series(6,7) n;
SELECT public.record_subscription_start(t.u(n),'sub_fixture_new_'||n,t.d(38),t.d(38),t.d(69)) FROM generate_series(6,7) n;
SELECT t.ok((SELECT (t.sub(6,t.d(45))->>'eligible')::boolean AND t.sub(6,t.d(45))->>'subscriptionId'='sub_fixture_new_6' AND (t.sub(6,t.d(45))->>'exportsCounted')::int=0),'month-1 exports, cancelled, new subscription on the 8th, 0 exports: eligible (new subscription)');
SELECT t.export(7,701,t.d(40),false);
SELECT t.ok((SELECT NOT (t.sub(7,t.d(45))->>'eligible')::boolean AND (t.sub(7,t.d(45))->>'exportsCounted')::int=1),'same, 1 export in the new cycle: not eligible');
SELECT t.ok((SELECT t.sub(6,t.d(20))->>'subscriptionId'='sub_fixture_old_6' AND t.sub(6,t.d(20))->>'reason'='exports_used'),'asOf before the new subscription evaluates the earlier subscription');

-- Reactivation before the paid period ends keeps the same subscription and start.
SELECT public.record_subscription_start(t.u(8),'sub_fixture_8',t.d(0),t.d(0),t.d(31));
SELECT t.ok(NOT public.record_subscription_start(t.u(8),'sub_fixture_8',t.d(20),t.d(20),t.d(51)),'reactivation is not a new subscription');
SELECT t.ok((SELECT first_paid_at=t.d(0) AND first_cycle_end=t.d(31) FROM public.subscription_starts WHERE stripe_subscription_id='sub_fixture_8'),'reactivation keeps start and first cycle end (no new guarantee)');
DO $$ BEGIN
  UPDATE public.subscription_starts SET first_paid_at=t.d(20) WHERE stripe_subscription_id='sub_fixture_8';
  RAISE EXCEPTION 'FAIL: subscription start was overwritten';
EXCEPTION WHEN SQLSTATE '55000' THEN RAISE NOTICE 'PASS: stored subscription start is immutable';
END $$;

-- Plan upgrade or interval change on day 10 keeps the start date.
SELECT public.record_subscription_start(t.u(9),'sub_fixture_9',t.d(0),t.d(0),t.d(31));
SELECT public.record_subscription_start(t.u(9),'sub_fixture_9',t.d(0),t.d(10),t.d(375));
SELECT t.ok((SELECT (t.sub(9,t.d(24))->>'eligible')::boolean AND (t.sub(9,t.d(24))->>'startedAt')::timestamptz=t.d(0)),'plan upgrade on day 10, 0 exports: eligible, start date unchanged');

-- Export files deleted after 14 days do not change the count.
SELECT public.record_subscription_start(t.u(10),'sub_fixture_10',t.d(0),t.d(0),t.d(31));
SELECT t.menu(10,1001);
SELECT t.export(10,1001,t.d(2),false);
INSERT INTO storage.objects(bucket_id,name) VALUES ('menu-exports', t.u(10)||'/'||t.m(1001)||'/menu_pdf_fixture.pdf');
DELETE FROM storage.objects WHERE name LIKE t.u(10)||'/%';
UPDATE public.saved_menus SET status='deleted' WHERE id=t.m(1001);
DELETE FROM public.saved_menus WHERE id=t.m(1001);
SELECT t.ok((SELECT (t.sub(10,t.d(16))->>'exportsCounted')::int=1),'exported files auto-deleted after 14 days (and menu purged): count unchanged');
SELECT t.ok((SELECT count(*)=0 FROM pg_constraint WHERE conrelid='public.pdf_export_log'::regclass AND contype='f'),'export log has no foreign keys to menus or billing tables');

-- Retry with the same export-job key cannot double-count.
SELECT t.ok(public.log_pdf_export(t.u(10),t.m(1002),false,'export-menu:fixture-retry-key'),'first log write inserts');
SELECT t.ok(NOT public.log_pdf_export(t.u(10),t.m(1002),false,'export-menu:fixture-retry-key'),'retry with the same job key is ignored');
SELECT t.ok((SELECT count(*)=1 FROM public.pdf_export_log WHERE export_key='export-menu:fixture-retry-key'),'retry leaves exactly one row');

-- Menu Pass.
SELECT t.menu(11,1101); SELECT t.paid_pass(11,1101,t.d(0),false);
SELECT t.ok((SELECT (t.pass(11,1101,t.d(5))->>'eligible')::boolean AND NOT (t.pass(11,1101,t.d(5))->>'exportedSincePurchase')::boolean),'bought without a subscription, menu not exported, day 5: eligible');
SELECT t.menu(12,1201); SELECT t.paid_pass(12,1201,t.d(0),false); SELECT t.export(12,1201,t.d(1),true);
SELECT t.ok((SELECT NOT (t.pass(12,1201,t.d(5))->>'eligible')::boolean AND t.pass(12,1201,t.d(5))->>'reason'='exported_since_purchase'),'bought without a subscription, that menu exported, day 5: not eligible');
SELECT t.menu(13,1301); SELECT t.menu(13,1302); SELECT t.paid_pass(13,1301,t.d(0),false); SELECT t.paid_pass(13,1302,t.d(0),false);
SELECT t.export(13,1302,t.d(2),true);
SELECT t.ok((SELECT (t.pass(13,1301,t.d(5))->>'eligible')::boolean AND NOT (t.pass(13,1302,t.d(5))->>'eligible')::boolean),'menu A not exported eligible, menu B exported not eligible');
INSERT INTO public.subscriptions(user_id,tier,status,current_period_end) VALUES (t.u(14),'home_chef','active',now()+interval '20 days')
  ON CONFLICT (user_id) DO UPDATE SET tier='home_chef', status='active', current_period_end=now()+interval '20 days';
SELECT t.menu(14,1401);
INSERT INTO public.menu_purchases(user_id,menu_id,provider_session_id,status,menu_title_snapshot) VALUES (t.u(14),t.m(1401),'refund-fixture-14','pending','Refund fixture 1401');
UPDATE public.menu_purchases SET status='paid' WHERE provider_session_id='refund-fixture-14';
SELECT t.ok((SELECT purchased_at IS NOT NULL AND had_active_subscription_at_purchase FROM public.menu_purchases WHERE provider_session_id='refund-fixture-14'),'purchase during an active subscription is stamped once when paid');
UPDATE public.subscriptions SET tier='free', status='canceled' WHERE user_id=t.u(14);
UPDATE public.menu_purchases SET updated_at=now() WHERE provider_session_id='refund-fixture-14';
SELECT t.ok((SELECT had_active_subscription_at_purchase FROM public.menu_purchases WHERE provider_session_id='refund-fixture-14'),'status at purchase decides even after the subscription ends');
SELECT public.log_pdf_export(t.u(14),t.m(1401),true,'export-menu:fixture-14');
SELECT t.ok((SELECT (t.pass(14,1401,now()+interval '5 days')->>'eligible')::boolean AND (t.pass(14,1401,now()+interval '5 days')->>'boughtDuringSubscription')::boolean),'bought during an active subscription, menu exported, day 5: eligible');
SELECT t.menu(16,1601);
INSERT INTO public.menu_purchases(user_id,menu_id,provider_session_id,status) VALUES (t.u(16),t.m(1601),'refund-fixture-16-pending','pending');
UPDATE public.menu_purchases SET status='paid' WHERE provider_session_id='refund-fixture-16-pending';
SELECT t.ok((SELECT NOT had_active_subscription_at_purchase FROM public.menu_purchases WHERE provider_session_id='refund-fixture-16-pending'),'purchase without a subscription is stamped as such');
SELECT t.ok((SELECT NOT (t.pass(11,1101,t.d(31))->>'eligible')::boolean AND t.pass(11,1101,t.d(31))->>'reason'='outside_30_days'),'any Menu Pass, day 31: not eligible');
SELECT t.ok((SELECT NOT (t.pass(14,1401,now()+interval '31 days')->>'eligible')::boolean),'Menu Pass bought during a subscription, day 31: not eligible');
SELECT t.menu(15,1501); SELECT t.export(15,1501,t.d(0),false); SELECT t.paid_pass(15,1501,t.d(10),false);
SELECT t.ok((SELECT (t.pass(15,1501,t.d(15))->>'eligible')::boolean),'menu exported before purchase (earlier subscription), not since: eligible');
UPDATE public.saved_menus SET status='deleted' WHERE id=t.m(1101);
SELECT t.ok((SELECT (t.pass(11,1101,t.d(5))->>'eligible')::boolean AND t.pass(11,1101,t.d(5))->>'menuTitle'='Refund fixture 1101'),'already-deleted menu keeps a result with the purchase title');

-- (i) Account deletion removes every export-log row of that user only; purchases stay.
SELECT t.export(17,1701,t.d(1),false); SELECT t.export(17,1702,t.d(2),true); SELECT t.export(18,1801,t.d(1),false);
SELECT t.menu(17,1703); SELECT t.paid_pass(17,1703,t.d(0),false);
SELECT public.record_subscription_start(t.u(17),'sub_fixture_17',t.d(0),t.d(0),t.d(31));
SET ROLE service_role;
DELETE FROM public.saved_menus WHERE user_id=t.u(17);
SELECT t.ok(public.delete_refund_records_for(t.u(17))=2,'account deletion removes all of the user''s export-log rows');
RESET ROLE;
DELETE FROM auth.users WHERE id=t.u(17);
SELECT t.ok((SELECT count(*)=0 FROM public.pdf_export_log WHERE user_id=t.u(17)) AND (SELECT count(*)=0 FROM public.subscription_starts WHERE user_id=t.u(17)),'no export records or start link remain after account deletion');
SELECT t.ok((SELECT count(*)=1 FROM public.pdf_export_log WHERE user_id=t.u(18)),'other users'' export-log rows are untouched');
SELECT t.ok((SELECT count(*)=1 AND bool_and(menu_id IS NULL AND menu_title_snapshot='Refund fixture 1703' AND provider_payment_ref='pi_fixture_17_1703' AND user_id=t.u(17)) FROM public.menu_purchases WHERE user_id=t.u(17)),'retained purchase record keeps user ID, payment reference and title; menu link removed');

-- (ii) Access: server-only writers; owner reads own result; admin-only support lookup.
SELECT t.ok(NOT has_function_privilege('authenticated','public.refund_eligibility_for(uuid,timestamptz)','EXECUTE') AND NOT has_function_privilege('authenticated','public.log_pdf_export(uuid,uuid,boolean,text)','EXECUTE') AND NOT has_function_privilege('authenticated','public.record_subscription_start(uuid,text,timestamptz,timestamptz,timestamptz)','EXECUTE') AND NOT has_function_privilege('authenticated','public.delete_refund_records_for(uuid)','EXECUTE'),'clients cannot call the shared decision or any writer');
SELECT t.ok(NOT has_function_privilege('anon','public.my_refund_eligibility()','EXECUTE') AND NOT has_function_privilege('anon','public.admin_refund_eligibility(text,timestamptz)','EXECUTE'),'anonymous callers have no access');
SELECT t.ok(NOT has_table_privilege('authenticated','public.pdf_export_log','SELECT') AND NOT has_table_privilege('authenticated','public.pdf_export_log','INSERT') AND NOT has_table_privilege('authenticated','public.subscription_starts','SELECT'),'clients cannot read or write the log or starts');
INSERT INTO public.user_roles(user_id,role) VALUES (t.u(20),'admin');
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub',t.u(2),'role','authenticated')::text, true);
SELECT t.ok((SELECT public.my_refund_eligibility()->'subscription'->>'subscriptionId'='sub_fixture_2'),'owner reads only their own result');
DO $$ BEGIN
  PERFORM public.admin_refund_eligibility('refund-1@example.test', NULL);
  RAISE EXCEPTION 'FAIL: normal user used the support lookup';
EXCEPTION WHEN SQLSTATE '42501' THEN RAISE NOTICE 'PASS: a normal user cannot read anyone else''s result';
END $$;
SELECT set_config('request.jwt.claims', json_build_object('sub',t.u(20),'role','authenticated')::text, true);
SELECT t.ok((SELECT r->>'accountDeleted'='false' AND (r->'subscription'->>'eligible')::boolean AND r->>'userId'=t.u(1)::text FROM public.admin_refund_eligibility('Refund-1@example.test', t.d(24)) r),'admin support lookup by email with asOf');
SELECT t.ok((SELECT NOT (r->'subscription'->>'eligible')::boolean FROM public.admin_refund_eligibility('refund-1@example.test', t.d(40)) r),'asOf decides by the date the email was received');
SELECT t.ok((SELECT r->>'accountDeleted'='true' AND r->>'message'='no export records (account deleted)' AND jsonb_array_length(r->'menuPasses')=0 FROM public.admin_refund_eligibility('refund-17@example.test', NULL) r),'deleted account returns a clear no-export-records result');
RESET ROLE;
ROLLBACK;
