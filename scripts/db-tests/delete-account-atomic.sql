-- Atomic account deletion (SEC-003) SQL safeguard suite.
-- Verifies public.delete_account_data_for(uuid):
--   1. Denies EXECUTE to authenticated and anon; rejects NULL p_user_id.
--   2. Blocks and deletes ZERO rows across saved_menus, menu_recipes,
--      pdf_export_log, subscription_starts, usage_counters, payment_contexts,
--      profiles, payment_customers, entitlements, and billing_subscriptions for:
--      (a) trialing subscription
--      (b) past_due subscription with active subscription entitlement
--      (c) active subscription with cancel_at_period_end = true and NULL current_period_end
--      (d) multiple billing_subscriptions rows (newest canceled, older active)
--      (e) admin-granted subscription entitlement (no billing_subscriptions row)
--   3. Atomically removes all user rows and preserves accounting ledger when eligible.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;

CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: %', label;
  END IF;
  RAISE NOTICE 'PASS: %', label;
END $$;

CREATE FUNCTION t.raises_msg(statement text, expected_substr text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF position(expected_substr in SQLERRM) = 0 THEN
      RAISE EXCEPTION 'FAIL: % (unexpected error: %)', label, SQLERRM;
    END IF;
    RAISE NOTICE 'PASS: % (%)', label, SQLERRM;
    RETURN;
  END;
  RAISE EXCEPTION 'FAIL: % (no error)', label;
END $$;

CREATE FUNCTION t.seed_user_data(p_uid uuid, p_menu_id uuid, p_tag text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO auth.users(id, email) VALUES (p_uid, p_tag || '@example.test');

  -- Ensure profile and usage_counters exist with non-zero counters
  INSERT INTO public.profiles(user_id, email, display_name)
  VALUES (p_uid, p_tag || '@example.test', 'User ' || p_tag)
  ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name;

  INSERT INTO public.saved_menus(
    id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
  ) VALUES (
    p_menu_id, p_uid, 'Menu ' || p_tag, 'Phrase ' || p_tag, current_date, 2, 'Tokyo', 60, 'USD',
    '{"carteBlanche":{"phrase":"Test"},"manifesto":[],"dishes":[{"name":"Dish 1"}],"totalCost":60}'::jsonb,
    '{}'::jsonb, 'saved', false
  );

  INSERT INTO public.menu_recipes(menu_id, dish_index, recipe)
  VALUES (p_menu_id, 0, '{"steps":["Cook"]}'::jsonb);

  INSERT INTO public.pdf_export_log(user_id, menu_id, menu_pass_at_export, subscription_id, export_key)
  VALUES (p_uid, p_menu_id, false, 'sub_' || p_tag, 'export_key_' || p_tag || '_0001');

  INSERT INTO public.subscription_starts(stripe_subscription_id, user_id, first_paid_at, first_cycle_end)
  VALUES ('sub_start_' || p_tag, p_uid, now() - interval '2 days', now() + interval '28 days');

  INSERT INTO public.usage_counters(user_id, weekly_menus, weekly_pdfs, total_saved_menus)
  VALUES (p_uid, 3, 2, 1)
  ON CONFLICT (user_id) DO UPDATE
    SET weekly_menus = 3, weekly_pdfs = 2, total_saved_menus = 1;

  INSERT INTO public.payment_contexts(user_id, menu_id, intended_action, tier_selection, billing_cycle)
  VALUES (p_uid, p_menu_id, 'export_pdf', 'home_chef', 'monthly');

  INSERT INTO public.payment_customers(user_id, provider, livemode, provider_customer_id)
  VALUES (p_uid, 'paddle', false, 'ctm_' || p_tag);
END $$;

CREATE FUNCTION t.assert_all_user_data_intact(p_uid uuid, p_menu_id uuid, p_label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM t.ok(
    (SELECT count(*) = 1 FROM public.saved_menus WHERE id = p_menu_id AND user_id = p_uid)
    AND (SELECT count(*) = 1 FROM public.menu_recipes WHERE menu_id = p_menu_id)
    AND (SELECT count(*) = 1 FROM public.pdf_export_log WHERE user_id = p_uid)
    AND (SELECT count(*) = 1 FROM public.subscription_starts WHERE user_id = p_uid)
    AND (SELECT weekly_menus = 3 AND weekly_pdfs = 2 FROM public.usage_counters WHERE user_id = p_uid)
    AND (SELECT count(*) = 1 FROM public.payment_contexts WHERE user_id = p_uid)
    AND (SELECT count(*) = 1 FROM public.profiles WHERE user_id = p_uid)
    AND (SELECT count(*) = 1 FROM public.payment_customers WHERE user_id = p_uid),
    p_label || ': zero rows deleted across all tables when blocked'
  );
END $$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

-- Seed payment provider needed by FK on billing_subscriptions/payment_customers
SET ROLE service_role;
INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES ('paddle', 'Paddle Billing', 'sandbox', true, false, ARRAY['checkout','webhook','subscription'])
ON CONFLICT (provider) DO NOTHING;
RESET ROLE;

\set u_trial    '''d1000000-0000-4000-8000-000000000001'''
\set m_trial    '''d2000000-0000-4000-8000-000000000001'''
\set u_pastdue  '''d1000000-0000-4000-8000-000000000002'''
\set m_pastdue  '''d2000000-0000-4000-8000-000000000002'''
\set u_nullend  '''d1000000-0000-4000-8000-000000000003'''
\set m_nullend  '''d2000000-0000-4000-8000-000000000003'''
\set u_multi    '''d1000000-0000-4000-8000-000000000004'''
\set m_multi    '''d2000000-0000-4000-8000-000000000004'''
\set u_admin    '''d1000000-0000-4000-8000-000000000005'''
\set m_admin    '''d2000000-0000-4000-8000-000000000005'''
\set u_eligible '''d1000000-0000-4000-8000-000000000006'''
\set m_eligible '''d2000000-0000-4000-8000-000000000006'''

-- 1. Permission checks: anon and authenticated cannot execute delete_account_data_for
SELECT t.ok(
  NOT has_function_privilege('anon', 'public.delete_account_data_for(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.delete_account_data_for(uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.delete_account_data_for(uuid)', 'EXECUTE'),
  'delete_account_data_for is executable by service_role only'
);

SET ROLE service_role;
SELECT t.raises_msg(
  'SELECT public.delete_account_data_for(NULL)',
  'user_id_required',
  'delete_account_data_for rejects NULL user_id'
);
RESET ROLE;

-- 2a. Blocked Case: trialing subscription
SELECT t.seed_user_data(:u_trial, :m_trial, 'trialing');
INSERT INTO public.billing_subscriptions(
  user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, current_period_end
) VALUES (
  :u_trial, 'paddle', false, 'sub_trialing_01', 'home_chef', 'monthly', 'trialing', now() + interval '7 days'
);

SET ROLE service_role;
SELECT t.raises_msg(
  format($$SELECT public.delete_account_data_for(%L)$$, :u_trial),
  'active_paid_subscription_blocks_deletion',
  'blocks deletion for trialing subscription'
);
RESET ROLE;
SELECT t.assert_all_user_data_intact(:u_trial, :m_trial, 'trialing subscription');
SELECT t.ok(
  (SELECT user_id = :u_trial AND status = 'trialing' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_trialing_01'),
  'trialing billing_subscriptions row remains intact'
);

-- 2b. Blocked Case: past_due subscription with active subscription entitlement
SELECT t.seed_user_data(:u_pastdue, :m_pastdue, 'pastdue');
INSERT INTO public.billing_subscriptions(
  user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, current_period_end
) VALUES (
  :u_pastdue, 'paddle', false, 'sub_pastdue_01', 'pro_host', 'monthly', 'past_due', now() + interval '5 days'
);
INSERT INTO public.entitlements(user_id, type, tier, status, source, ends_at)
VALUES (:u_pastdue, 'subscription', 'pro_host', 'active', 'subscription', now() + interval '5 days');

SET ROLE service_role;
SELECT t.raises_msg(
  format($$SELECT public.delete_account_data_for(%L)$$, :u_pastdue),
  'active_paid_subscription_blocks_deletion',
  'blocks deletion for past_due subscription with active entitlement'
);
RESET ROLE;
SELECT t.assert_all_user_data_intact(:u_pastdue, :m_pastdue, 'past_due with active entitlement');
SELECT t.ok(
  (SELECT status = 'active' FROM public.entitlements WHERE user_id = :u_pastdue AND type = 'subscription'),
  'past_due active entitlement remains active'
);

-- 2c. Blocked Case: active subscription with cancel_at_period_end = true and NULL current_period_end
SELECT t.seed_user_data(:u_nullend, :m_nullend, 'nullend');
INSERT INTO public.billing_subscriptions(
  user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, cancel_at_period_end, current_period_end
) VALUES (
  :u_nullend, 'paddle', false, 'sub_nullend_01', 'home_chef', 'annual', 'active', true, NULL
);

SET ROLE service_role;
SELECT t.raises_msg(
  format($$SELECT public.delete_account_data_for(%L)$$, :u_nullend),
  'active_paid_subscription_blocks_deletion',
  'blocks deletion for active subscription with NULL current_period_end'
);
RESET ROLE;
SELECT t.assert_all_user_data_intact(:u_nullend, :m_nullend, 'active with NULL current_period_end');

-- 2d. Blocked Case: multiple subscription rows (newest updated_at is canceled, older is active)
SELECT t.seed_user_data(:u_multi, :m_multi, 'multi');
INSERT INTO public.billing_subscriptions(
  user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, current_period_end, updated_at
) VALUES
  (:u_multi, 'paddle', false, 'sub_multi_old_active', 'home_chef', 'monthly', 'active', now() + interval '20 days', now() - interval '2 days'),
  (:u_multi, 'paddle', false, 'sub_multi_new_canceled', 'pro_host', 'monthly', 'canceled', now() - interval '1 day', now());

SET ROLE service_role;
SELECT t.raises_msg(
  format($$SELECT public.delete_account_data_for(%L)$$, :u_multi),
  'active_paid_subscription_blocks_deletion',
  'blocks deletion when older of multiple billing_subscriptions rows is active'
);
RESET ROLE;
SELECT t.assert_all_user_data_intact(:u_multi, :m_multi, 'multiple subscription rows');
SELECT t.ok(
  (SELECT count(*) = 2 FROM public.billing_subscriptions WHERE user_id = :u_multi),
  'all multiple billing_subscriptions rows remain linked to user'
);

-- 2e. Blocked Case: admin-granted subscription entitlement (no billing_subscriptions row)
SELECT t.seed_user_data(:u_admin, :m_admin, 'admingrant');
INSERT INTO public.entitlements(user_id, type, tier, status, source, ends_at, admin_reason)
VALUES (:u_admin, 'subscription', 'pro_host', 'active', 'admin', NULL, 'VIP comp');

SET ROLE service_role;
SELECT t.raises_msg(
  format($$SELECT public.delete_account_data_for(%L)$$, :u_admin),
  'active_paid_subscription_blocks_deletion',
  'blocks deletion for admin-granted subscription entitlement'
);
RESET ROLE;
SELECT t.assert_all_user_data_intact(:u_admin, :m_admin, 'admin-granted entitlement');
SELECT t.ok(
  (SELECT status = 'active' FROM public.entitlements WHERE user_id = :u_admin AND source = 'admin'),
  'admin-granted entitlement remains active'
);

-- 3. Allowed Case: eligible account deletes all user data atomically and retains accounting ledger
SELECT t.seed_user_data(:u_eligible, :m_eligible, 'eligible');
INSERT INTO public.billing_subscriptions(
  user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, current_period_end
) VALUES (
  :u_eligible, 'paddle', false, 'sub_eligible_canceled', 'home_chef', 'monthly', 'canceled', now() - interval '1 day'
);
INSERT INTO public.entitlements(user_id, type, tier, status, source, ends_at)
VALUES (:u_eligible, 'subscription', 'home_chef', 'active', 'subscription', now() - interval '1 hour');
INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, menu_id, menu_title_snapshot, status, amount_cents, currency
) VALUES (
  :u_eligible, 'paddle', false, 'menu_pass', 'cs_eligible_ledger', :m_eligible, 'Menu eligible', 'paid', 499, 'USD'
);
INSERT INTO public.entitlements(user_id, type, menu_id, status, source)
VALUES (:u_eligible, 'menu_pass', :m_eligible, 'active', 'payment');

SET ROLE service_role;
SELECT public.delete_account_data_for(:u_eligible);
RESET ROLE;

SELECT t.ok(
  (SELECT count(*) = 0 FROM public.saved_menus WHERE user_id = :u_eligible)
  AND (SELECT count(*) = 0 FROM public.menu_recipes WHERE menu_id = :m_eligible)
  AND (SELECT count(*) = 0 FROM public.pdf_export_log WHERE user_id = :u_eligible)
  AND (SELECT count(*) = 0 FROM public.subscription_starts WHERE user_id = :u_eligible)
  AND (SELECT count(*) = 0 FROM public.usage_counters WHERE user_id = :u_eligible)
  AND (SELECT count(*) = 0 FROM public.payment_contexts WHERE user_id = :u_eligible)
  AND (SELECT count(*) = 0 FROM public.profiles WHERE user_id = :u_eligible)
  AND (SELECT count(*) = 0 FROM public.payment_customers WHERE user_id = :u_eligible),
  'eligible delete_account_data_for removes all user personal, menu, refund, counter, context, profile, and customer rows'
);

SELECT t.ok(
  (SELECT user_id IS NULL FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_eligible_canceled')
  AND (SELECT count(*) = 0 FROM public.entitlements WHERE user_id = :u_eligible AND status = 'active')
  AND (SELECT status = 'paid' AND menu_id IS NULL AND menu_title_snapshot = 'Menu eligible' FROM public.payments WHERE provider_session_id = 'cs_eligible_ledger'),
  'eligible delete_account_data_for anonymizes subscription, ends entitlements, and preserves paid ledger with title snapshot'
);

DELETE FROM auth.users WHERE id = :u_eligible;
SELECT t.ok(
  (SELECT count(*) = 0 FROM auth.users WHERE id = :u_eligible),
  'auth.users deletion succeeds after delete_account_data_for'
);

ROLLBACK;
