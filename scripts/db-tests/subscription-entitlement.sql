-- ## Modification Guide
-- Run only against disposable replay; all fixtures and mutations roll back.
-- Cancellation boundary: a scheduled cancellation keeps paid limits until current_period_end;
-- Free applies once the period has passed or the subscription is deleted (status canceled).
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
CREATE FUNCTION t.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('ff000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- Effective limits exactly as the signed-in user sees them.
CREATE FUNCTION t.pdf_limit(n int) RETURNS int LANGUAGE plpgsql AS $$
DECLARE v int;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', t.u(n)::text, true);
  SELECT weekly_pdf_limit INTO v FROM public.get_effective_limits();
  PERFORM set_config('request.jwt.claim.sub', '', true);
  RETURN v;
END $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;
INSERT INTO auth.users(id,email) SELECT t.u(n), 'cancel-'||n||'@example.test' FROM generate_series(1,4) n;
SELECT public.ensure_account_rows_for(t.u(n)) FROM generate_series(1,4) n;

-- 1: cancellation scheduled, period still running (both Stripe fields set, as the portal does).
UPDATE public.subscriptions SET tier='home_chef', status='active', cancel_at_period_end=true,
  cancel_at=now()+interval '1 day', current_period_end=now()+interval '1 day' WHERE user_id=t.u(1);
-- 2: cancellation scheduled, period end just passed (deletion webhook not yet received).
UPDATE public.subscriptions SET tier='home_chef', status='active', cancel_at_period_end=true,
  cancel_at=now()-interval '1 second', current_period_end=now()-interval '1 second' WHERE user_id=t.u(2);
-- 3: subscription deleted (webhook sets status canceled, tier free).
UPDATE public.subscriptions SET tier='free', status='canceled', cancel_at_period_end=true,
  current_period_end=now()+interval '1 day' WHERE user_id=t.u(3);
-- 4: cancellation scheduled via cancel_at only.
UPDATE public.subscriptions SET tier='pro_host', status='active', cancel_at_period_end=false,
  cancel_at=now()+interval '3 days', current_period_end=now()+interval '3 days' WHERE user_id=t.u(4);

SELECT t.ok(t.pdf_limit(1)=(SELECT weekly_pdf_limit FROM public.get_tier_limits('home_chef')),'scheduled cancellation keeps paid limits until the period end');
SELECT t.ok(t.pdf_limit(2)=(SELECT weekly_pdf_limit FROM public.get_tier_limits('free')),'Free limits apply once the period end has passed');
SELECT t.ok(t.pdf_limit(3)=(SELECT weekly_pdf_limit FROM public.get_tier_limits('free')),'Free limits apply after the subscription is deleted');
SELECT t.ok(t.pdf_limit(4)=(SELECT weekly_pdf_limit FROM public.get_tier_limits('pro_host')),'cancel_at-only scheduling keeps paid limits until that date');

SET ROLE service_role;
SELECT t.ok((SELECT tier='home_chef' FROM public.consume_usage_quota_for('menu',t.u(1))),'generation quota uses the paid tier while cancellation is scheduled');
SELECT t.ok((SELECT tier='free' FROM public.consume_usage_quota_for('menu',t.u(2))),'generation quota uses Free after the period end');
RESET ROLE;
SELECT t.ok((SELECT data_type='timestamp with time zone' AND is_nullable='YES' FROM information_schema.columns WHERE table_schema='public' AND table_name='subscriptions' AND column_name='cancel_at'),'cancel_at is an optional timestamp column');
ROLLBACK;
