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

SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}',true);
SELECT t.ok((SELECT count(*) FROM public.subscription_refunds)=1
  AND (SELECT stripe_subscription_id FROM public.subscription_refunds)='sub_a','owner reads only own refund records');
RESET ROLE;
SELECT t.ok(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='menu_purchases' AND column_name='refunded_amount_cents'),'Menu Pass purchases store the refunded amount');
ROLLBACK;
