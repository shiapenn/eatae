-- Stage 7 wipe — EXECUTED 2026-10-31 after CONFIRM WIPE (Step 0 = migration 0022, Step 1 via data tool). Storage step pending.
-- Runs only after the owner sends CONFIRM WIPE. Dry run: 2026-10-31 07:50 UTC.
-- Keeps all four auth users, profiles, roles, app_settings and option tables.

-- STEP 0 — rollback snapshot (applied first as its own additive change).
-- Private schema, no grants to anon/authenticated; dropped only after owner acceptance.
CREATE SCHEMA IF NOT EXISTS stage7_backup;
REVOKE ALL ON SCHEMA stage7_backup FROM PUBLIC, anon, authenticated;
CREATE TABLE stage7_backup.saved_menus         AS SELECT * FROM public.saved_menus;
CREATE TABLE stage7_backup.menu_recipes        AS SELECT * FROM public.menu_recipes;
CREATE TABLE stage7_backup.menu_feedback       AS SELECT * FROM public.menu_feedback;
CREATE TABLE stage7_backup.menu_events         AS SELECT * FROM public.menu_events;
CREATE TABLE stage7_backup.feedback            AS SELECT * FROM public.feedback;
CREATE TABLE stage7_backup.generation_requests AS SELECT * FROM public.generation_requests;
CREATE TABLE stage7_backup.menu_purchases      AS SELECT * FROM public.menu_purchases;
CREATE TABLE stage7_backup.payment_contexts    AS SELECT * FROM public.payment_contexts;
CREATE TABLE stage7_backup.subscriptions       AS SELECT * FROM public.subscriptions;
CREATE TABLE stage7_backup.usage_counters      AS SELECT * FROM public.usage_counters;

-- STEP 1 — the wipe: one DO block = one transaction. Any failed check raises and
-- rolls back every statement. Triggers and constraints stay enabled; no CASCADE/TRUNCATE.
DO $$
DECLARE
  keep text[] := ARRAY['info@eatae.xyz','info.shiapenn@gmail.com','kr.shiapenn@gmail.com','valtteripenn@gmail.com'];
  keep_ids uuid[];
  settings_before text;
  settings_after text;
BEGIN
  SELECT array_agg(id) INTO keep_ids FROM auth.users WHERE email = ANY(keep);
  IF (SELECT count(*) FROM auth.users) <> 4 OR cardinality(keep_ids) <> 4 THEN
    RAISE EXCEPTION 'precheck_failed: auth users differ from keep list';
  END IF;
  SELECT md5(string_agg(key||'='||value::text||'@'||version, ',' ORDER BY key))
    INTO settings_before FROM public.app_settings;

  -- Children of saved_menus first, then purchases/contexts, then menus.
  DELETE FROM public.menu_feedback       WHERE menu_id IS NOT NULL;
  DELETE FROM public.menu_recipes        WHERE menu_id IS NOT NULL;
  DELETE FROM public.menu_events         WHERE id IS NOT NULL;
  DELETE FROM public.feedback            WHERE id IS NOT NULL;
  DELETE FROM public.waitlist_signups    WHERE id IS NOT NULL;
  DELETE FROM public.generation_requests WHERE request_id IS NOT NULL;
  DELETE FROM public.payment_contexts    WHERE id IS NOT NULL;
  DELETE FROM public.menu_purchases      WHERE id IS NOT NULL;  -- checkout sessions + payment refs
  DELETE FROM public.saved_menus         WHERE id IS NOT NULL;  -- counter trigger fires; usage reset below
  DELETE FROM public.rate_limit_windows  WHERE id IS NOT NULL;

  -- Kept accounts: one clean free plan, no Stripe identifiers, zero usage.
  UPDATE public.subscriptions SET
    tier='free', status='active', billing_cycle=NULL,
    stripe_customer_id=NULL, stripe_subscription_id=NULL,
    current_period_start=NULL, current_period_end=NULL,
    cancel_at_period_end=DEFAULT, canceled_at=NULL, pdf_exports_at_cancel=NULL,
    grace_period_end=NULL, last_payment_error=NULL, payment_retry_count=DEFAULT
  WHERE user_id = ANY(keep_ids);
  UPDATE public.usage_counters SET
    weekly_menus=0, weekly_pdfs=0, total_saved_menus=0,
    week_start_date=date_trunc('week', now() AT TIME ZONE 'UTC')::date
  WHERE user_id = ANY(keep_ids);

  -- Postchecks (fail closed).
  IF EXISTS (SELECT 1 FROM public.saved_menus) OR EXISTS (SELECT 1 FROM public.menu_recipes)
     OR EXISTS (SELECT 1 FROM public.menu_purchases) OR EXISTS (SELECT 1 FROM public.payment_contexts)
     OR EXISTS (SELECT 1 FROM public.generation_requests) OR EXISTS (SELECT 1 FROM public.menu_events)
     OR EXISTS (SELECT 1 FROM public.menu_feedback) OR EXISTS (SELECT 1 FROM public.feedback)
     OR EXISTS (SELECT 1 FROM public.rate_limit_windows) THEN
    RAISE EXCEPTION 'postcheck_failed: targeted rows survive';
  END IF;
  IF (SELECT count(*) FROM auth.users) <> 4
     OR (SELECT count(*) FROM public.profiles WHERE user_id = ANY(keep_ids)) <> 4
     OR NOT EXISTS (SELECT 1 FROM public.user_roles r JOIN auth.users u ON u.id=r.user_id
                    WHERE u.email='info@eatae.xyz' AND r.role='admin') THEN
    RAISE EXCEPTION 'postcheck_failed: identities, profiles or admin role changed';
  END IF;
  IF (SELECT count(*) FROM public.subscriptions WHERE user_id = ANY(keep_ids)
        AND tier='free' AND status='active'
        AND stripe_customer_id IS NULL AND stripe_subscription_id IS NULL) <> 4
     OR (SELECT count(*) FROM public.subscriptions WHERE user_id = ANY(keep_ids)) <> 4 THEN
    RAISE EXCEPTION 'postcheck_failed: subscription scaffolds';
  END IF;
  IF (SELECT count(*) FROM public.usage_counters WHERE user_id = ANY(keep_ids)
        AND weekly_menus=0 AND weekly_pdfs=0 AND total_saved_menus=0) <> 4 THEN
    RAISE EXCEPTION 'postcheck_failed: usage counters';
  END IF;
  SELECT md5(string_agg(key||'='||value::text||'@'||version, ',' ORDER BY key))
    INTO settings_after FROM public.app_settings;
  IF settings_after IS DISTINCT FROM settings_before THEN
    RAISE EXCEPTION 'postcheck_failed: app_settings changed';
  END IF;
END $$;

-- STEP 2 — Storage (after commit, Storage API only, never SQL): remove all
-- menu-exports objects (all orphaned once menus are gone); keep avatars.
-- Requires the service credential; unavailable to the agent at dry run.

-- RESTORE (post-commit rollback, rehearse on disposable Postgres first):
-- in one transaction with triggers bypassed (session_replication_role = replica,
-- because the menu stamp trigger rejects re-inserting succeeded generation rows),
-- re-insert stage7_backup tables in FK order: generation_requests (menu_id NULL),
-- saved_menus, menu_recipes, menu_feedback, menu_purchases, payment_contexts,
-- menu_events, feedback; then restore subscriptions/usage_counters columns by id.
-- Deleted Storage export files are not restorable (regenerable exports only).
