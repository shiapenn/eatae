#!/usr/bin/env bash
# Task 1 (0053): Two-session concurrency proof for apply_payment_event advisory lock + late-event guard.
# Verifies across two simultaneous psql connections that neither lock-acquisition ordering can leave older state.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must point at a disposable Postgres}"
case "$DATABASE_URL" in *supabase.co*|*pooler.supabase*) echo "Refusing hosted database"; exit 2;; esac
if [[ ! "$DATABASE_URL" =~ ^postgres(ql)?://([^@]+@)?(localhost|127\.0\.0\.1)(:[0-9]+)?/[a-zA-Z0-9_]*_test(\?.*)?$ ]]; then
  echo "Refusing database: DATABASE_URL host must be localhost/127.0.0.1 and database name must end in _test"; exit 2
fi

UID_CONC="e1000000-0000-4000-8000-000000005399"
EVT_A_NEW="53000000-0000-4000-8000-000000000081"
EVT_A_OLD="53000000-0000-4000-8000-000000000082"
EVT_B_OLD="53000000-0000-4000-8000-000000000083"
EVT_B_NEW="53000000-0000-4000-8000-000000000084"

cleanup() {
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X <<SQL >/dev/null 2>&1 || true
DELETE FROM public.entitlements WHERE user_id = '$UID_CONC'::uuid;
DELETE FROM public.billing_subscriptions WHERE user_id = '$UID_CONC'::uuid;
DELETE FROM public.payment_customers WHERE user_id = '$UID_CONC'::uuid;
DELETE FROM public.menu_events WHERE user_id = '$UID_CONC'::uuid;
DELETE FROM public.payment_events WHERE id IN ('$EVT_A_NEW'::uuid, '$EVT_A_OLD'::uuid, '$EVT_B_OLD'::uuid, '$EVT_B_NEW'::uuid);
DELETE FROM public.catalog_prices WHERE provider_price_id IN ('pri_conc_hc_m', 'pri_conc_ph_y');
DELETE FROM auth.users WHERE id = '$UID_CONC'::uuid;
SQL
}
trap cleanup EXIT

cleanup

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X <<SQL
INSERT INTO auth.users(id, email) VALUES ('$UID_CONC'::uuid, 't0053_conc@example.test');
INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES ('paddle', 'Paddle Billing', 'sandbox', true, false, ARRAY['checkout','webhook','subscription','refund','reconcile'])
ON CONFLICT (provider) DO NOTHING;
INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active)
VALUES
  ('subscription.home_chef', 'monthly', 'paddle', false, 'USD', 999, 'pri_conc_hc_m', 'pro_conc_hc', false),
  ('subscription.pro_host', 'annual', 'paddle', false, 'USD', 19900, 'pri_conc_ph_y', 'pro_conc_ph', false);

INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('$EVT_A_NEW'::uuid, 'paddle', 'evt_conc_a_new', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T18:10:00Z',
      'userId', '$UID_CONC',
      'providerCustomerId', 'ctm_conc_a',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_conc_a',
        'providerPriceId', 'pri_conc_ph_y',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T18:10:00Z',
        'currentPeriodEnd', '2027-11-29T18:10:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('$EVT_A_OLD'::uuid, 'paddle', 'evt_conc_a_old', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T18:00:00Z',
      'userId', '$UID_CONC',
      'providerCustomerId', 'ctm_conc_a',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_conc_a',
        'providerPriceId', 'pri_conc_hc_m',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T18:00:00Z',
        'currentPeriodEnd', '2026-12-29T18:00:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('$EVT_B_OLD'::uuid, 'paddle', 'evt_conc_b_old', false, 'received',
    jsonb_build_object(
      'type', 'subscription.created',
      'occurredAt', '2026-11-29T19:00:00Z',
      'userId', '$UID_CONC',
      'providerCustomerId', 'ctm_conc_a',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_conc_b',
        'providerPriceId', 'pri_conc_hc_m',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T19:00:00Z',
        'currentPeriodEnd', '2026-12-29T19:00:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('$EVT_B_NEW'::uuid, 'paddle', 'evt_conc_b_new', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T19:10:00Z',
      'userId', '$UID_CONC',
      'providerCustomerId', 'ctm_conc_a',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_conc_b',
        'providerPriceId', 'pri_conc_ph_y',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T19:10:00Z',
        'currentPeriodEnd', '2027-11-29T19:10:00Z',
        'cancelAtPeriodEnd', false
      )
    ));
SQL

wait_for_advisory_overlap() {
  local observed=0
  for _ in $(seq 1 30); do
    observed=$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -t -A -X -c "SELECT count(*) FROM pg_locks l1 JOIN pg_locks l2 ON l1.locktype = 'advisory' AND l2.locktype = 'advisory' AND l1.classid = l2.classid AND l1.objid = l2.objid AND l1.pid <> l2.pid WHERE l1.granted AND NOT l2.granted;")
    if [ "${observed:-0}" -ge 1 ]; then
      echo "$observed"
      return 0
    fi
    sleep 0.03
  done
  echo "0"
  return 0
}

# Race A: Session 1 acquires per-subscription advisory lock with NEWER event and sleeps 800ms before COMMIT;
# Session 2 starts 100ms later with OLDER event, locks its own payment_events row, and blocks at pg_advisory_xact_lock.
# Observer polls pg_locks while Session 1 holds the lock to prove two distinct PIDs overlapped on the same lock key.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -c "BEGIN; SET ROLE service_role; SELECT public.apply_payment_event('$EVT_A_NEW'::uuid); SELECT pg_sleep(0.8); COMMIT;" >/dev/null &
PID1=$!
sleep 0.1
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -c "BEGIN; SET ROLE service_role; SELECT public.apply_payment_event('$EVT_A_OLD'::uuid); COMMIT;" >/dev/null &
PID2=$!
OVERLAP_A=$(wait_for_advisory_overlap)
wait "$PID1"
wait "$PID2"
if [ "${OVERLAP_A:-0}" -lt 1 ]; then
  echo "FAIL: 0053-8a expected >=1 overlapping advisory-lock waiter in pg_locks, got ${OVERLAP_A:-0}"
  exit 1
fi

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.billing_subscriptions
     WHERE provider_subscription_id = 'sub_0053_conc_a'
       AND provider_price_id = 'pri_conc_ph_y'
       AND tier = 'pro_host'
       AND billing_cycle = 'annual'
  ) THEN
    RAISE EXCEPTION 'FAIL: 0053-8a billing_subscriptions did not retain newer state';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.payment_events WHERE id = '$EVT_A_NEW'::uuid AND status = 'processed'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.payment_events WHERE id = '$EVT_A_OLD'::uuid AND status = 'ignored'
  ) THEN
    RAISE EXCEPTION 'FAIL: 0053-8a unexpected payment_events statuses';
  END IF;
END \$\$;
SQL
echo "PASS: 0053-8a: concurrent sessions overlapped on advisory lock (waiters=${OVERLAP_A}) and newer state prevailed when newer committed first"

# Clean active entitlement before Race B (one active subscription entitlement per user)
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -c "UPDATE public.entitlements SET status = 'ended' WHERE user_id = '$UID_CONC'::uuid; UPDATE public.billing_subscriptions SET status = 'canceled' WHERE provider_subscription_id = 'sub_0053_conc_a';" >/dev/null

# Race B: Session 1 acquires per-subscription advisory lock with OLDER event and sleeps 800ms before COMMIT;
# Session 2 starts 100ms later with NEWER event and blocks at pg_advisory_xact_lock until Older commits.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -c "BEGIN; SET ROLE service_role; SELECT public.apply_payment_event('$EVT_B_OLD'::uuid); SELECT pg_sleep(0.8); COMMIT;" >/dev/null &
PID3=$!
sleep 0.1
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X -c "BEGIN; SET ROLE service_role; SELECT public.apply_payment_event('$EVT_B_NEW'::uuid); COMMIT;" >/dev/null &
PID4=$!
OVERLAP_B=$(wait_for_advisory_overlap)
wait "$PID3"
wait "$PID4"
if [ "${OVERLAP_B:-0}" -lt 1 ]; then
  echo "FAIL: 0053-8b expected >=1 overlapping advisory-lock waiter in pg_locks, got ${OVERLAP_B:-0}"
  exit 1
fi

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.billing_subscriptions
     WHERE provider_subscription_id = 'sub_0053_conc_b'
       AND provider_price_id = 'pri_conc_ph_y'
       AND tier = 'pro_host'
       AND billing_cycle = 'annual'
  ) THEN
    RAISE EXCEPTION 'FAIL: 0053-8b billing_subscriptions did not advance to newer state';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.entitlements
     WHERE user_id = '$UID_CONC'::uuid AND status = 'active' AND tier = 'pro_host'
  ) THEN
    RAISE EXCEPTION 'FAIL: 0053-8b active entitlement did not advance to pro_host';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.payment_events WHERE id = '$EVT_B_OLD'::uuid AND status = 'processed'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.payment_events WHERE id = '$EVT_B_NEW'::uuid AND status = 'processed'
  ) THEN
    RAISE EXCEPTION 'FAIL: 0053-8b unexpected payment_events statuses';
  END IF;
END \$\$;
SQL
echo "PASS: 0053-8b: concurrent sessions overlapped on advisory lock (waiters=${OVERLAP_B}) and newer state prevailed when older committed first"
echo "concurrent-subscription-events database suite passed (2 checks)"
