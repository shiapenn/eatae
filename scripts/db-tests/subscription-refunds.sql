-- ## Modification Guide
-- Run only against disposable replay; all fixtures roll back.
-- subscription_refunds: one row per charge (replay-safe upsert key), owners read only their
-- own rows, clients can never write; Menu Pass rows can store the refunded amount.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

SELECT t.ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.subscription_refunds'::regclass),'RLS is enabled');
SELECT t.ok(NOT has_table_privilege('anon','public.subscription_refunds','SELECT'),'anon cannot read');
SELECT t.ok(NOT has_table_privilege('authenticated','public.subscription_refunds','INSERT')
  AND NOT has_table_privilege('authenticated','public.subscription_refunds','UPDATE')
  AND NOT has_table_privilege('authenticated','public.subscription_refunds','DELETE'),'clients cannot write');

SET ROLE service_role;
INSERT INTO public.subscription_refunds(charge_id,user_id,stripe_subscription_id,amount_paid_cents,amount_refunded_cents,currency)
VALUES ('ch_a','00000000-0000-0000-0000-00000000000a','sub_a',799,300,'USD'),
       ('ch_b','00000000-0000-0000-0000-00000000000b','sub_b',799,799,'USD');
INSERT INTO public.subscription_refunds(charge_id,user_id,stripe_subscription_id,amount_paid_cents,amount_refunded_cents,currency)
VALUES ('ch_a','00000000-0000-0000-0000-00000000000a','sub_a',799,799,'USD')
ON CONFLICT (charge_id) DO UPDATE SET amount_refunded_cents=EXCLUDED.amount_refunded_cents;
RESET ROLE;
SELECT t.ok((SELECT count(*) FROM public.subscription_refunds WHERE charge_id='ch_a')=1
  AND (SELECT amount_refunded_cents FROM public.subscription_refunds WHERE charge_id='ch_a')=799,'replayed refund upserts one row with the cumulative amount');

SET ROLE service_role;
UPDATE public.subscription_refunds SET amount_refunded_cents=300, stripe_cancel_status='canceled' WHERE charge_id='ch_a';
UPDATE public.subscription_refunds SET stripe_cancel_status='failed', stripe_cancel_error='late failure' WHERE charge_id='ch_a';
RESET ROLE;
SELECT t.ok((SELECT amount_refunded_cents=799 AND stripe_cancel_status='canceled' AND stripe_cancel_error IS NULL FROM public.subscription_refunds WHERE charge_id='ch_a'),'stale partial replay and cancellation failure cannot regress durable refund facts');
SELECT t.ok((SELECT count(*) FROM pg_trigger WHERE tgname IN ('guard_subscription_refund_write','end_access_on_refund_insert','prevent_refunded_subscription_regrant'))=3,'refund/status serialization and no-regrant triggers installed');

INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-00000000000c','refund-recovery@example.test');
SET ROLE service_role;
UPDATE public.subscriptions SET tier='home_chef',status='active',stripe_subscription_id='sub_recovery' WHERE user_id='00000000-0000-0000-0000-00000000000c';
INSERT INTO public.subscription_refunds(charge_id,user_id,stripe_subscription_id,amount_paid_cents,amount_refunded_cents,currency)
VALUES ('ch_recovery','00000000-0000-0000-0000-00000000000c','sub_recovery',799,300,'USD');
RESET ROLE;
SELECT t.ok((SELECT tier='free' AND status='canceled' FROM public.subscriptions WHERE user_id='00000000-0000-0000-0000-00000000000c'),'refund insertion atomically ends paid access');
SET ROLE service_role;
UPDATE public.subscriptions SET tier='home_chef',status='active' WHERE user_id='00000000-0000-0000-0000-00000000000c';
RESET ROLE;
SELECT t.ok((SELECT tier='free' AND status='canceled' FROM public.subscriptions WHERE user_id='00000000-0000-0000-0000-00000000000c'),'stale status sync cannot regrant the refunded subscription');
SET ROLE service_role;
UPDATE public.subscriptions SET tier='home_chef',status='active',stripe_subscription_id='sub_new_recovery' WHERE user_id='00000000-0000-0000-0000-00000000000c';
RESET ROLE;
SELECT t.ok((SELECT tier='home_chef' AND status='active' FROM public.subscriptions WHERE user_id='00000000-0000-0000-0000-00000000000c'),'a new subscription remains eligible for paid access');

SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}',true);
SELECT t.ok((SELECT count(*) FROM public.subscription_refunds)=1
  AND (SELECT stripe_subscription_id FROM public.subscription_refunds)='sub_a','owner reads only own refund records');
RESET ROLE;
SELECT t.ok(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='menu_purchases' AND column_name='refunded_amount_cents'),'Menu Pass purchases store the refunded amount');
ROLLBACK;
