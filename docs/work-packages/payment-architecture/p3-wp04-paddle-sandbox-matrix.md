# P3-WP04 — Paddle sandbox scenario matrix

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02f, P3-WP03 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Owner

## Goal

Run the 23-scenario matrix in Paddle sandbox.

## Tasks

- [x] **First End-to-End Paddle Sandbox Menu Pass & Home Chef Monthly Purchases (2026-11-24):** `create-checkout` deployed (source SHA-256 `f2d90275...`) and frontend published. Real sandbox Menu Pass purchase succeeded (`txn_01m86hw093jrr2x32qta5esf58`, `payments.status = 'paid'` `543` cents / `44` tax, `payment_customers` `ctm_01m86hvzz1wk7j68fjvcc20ba8`, `entitlements.status = 'active'`, `customer.created` -> `200 ignored_unknown`, `transaction.completed` -> `200 processed`). Real sandbox Home Chef monthly purchase succeeded (`subscription.created`, `subscription.activated`, `transaction.completed` all `200 processed`, `/account/billing` accurate). Owner set quantity `1..1` on all five sandbox prices. Owner decision: the Paddle overlay stays for v1.
- [ ] **Receipts & Neutral-Wording Items:**
  - [ ] **Neutral wording (`PS4`, Draft PR `#117`):** replace remaining user-facing `"Stripe"` strings on checkout-return and pending-payment copy (`en.json`/`zh.json`); leave legal pages for Phase 4.
  - [ ] **Paddle receipts (`P3-WP02g`, planned):** fetch short-lived transaction invoice PDF link on demand via Paddle `GET /transactions/{id}/invoice` (never store/cache in `payments.receipt_url`; requires transactions read permission already granted).
- [ ] **Owner Dashboard-Driven Lifecycle Run (strict order):**
  1. **Pro Host upgrade** (in Paddle sandbox dashboard, change active Home Chef monthly subscription to Pro Host monthly):
     - Expected Paddle events: `subscription.updated`, `transaction.completed`
     - Expected normalized types: `subscription.updated`, `checkout.completed` (or `payment.succeeded`)
     - Expected DB state: `billing_subscriptions.tier = 'pro_host'`, `billing_subscriptions.status = 'active'`, `entitlements.tier = 'pro_host'`, `entitlements.status = 'active'`
  2. **Scheduled cancel** (schedule cancel at end of billing period):
     - Expected Paddle event: `subscription.updated` (`scheduled_change.action = 'cancel'`)
     - Expected normalized type: `subscription.updated` (`cancelAtPeriodEnd = true`)
     - Expected DB state: `billing_subscriptions.status = 'active'`, `billing_subscriptions.cancel_at_period_end = true`, `entitlements.status = 'active'`
  3. **Resume (remove scheduled cancel)**:
     - Expected Paddle event: `subscription.updated` (`scheduled_change = null`)
     - Expected normalized type: `subscription.updated` (`cancelAtPeriodEnd = false`)
     - Expected DB state: `billing_subscriptions.status = 'active'`, `billing_subscriptions.cancel_at_period_end = false`, `entitlements.status = 'active'`
  4. **Immediate cancel**:
     - Expected Paddle event: `subscription.canceled`
     - Expected normalized type: `subscription.canceled`
     - Expected DB state: `billing_subscriptions.status = 'canceled'`, `billing_subscriptions.canceled_at IS NOT NULL`, `entitlements.status = 'ended'`
  5. **Full refund of the Menu Pass**:
     - Expected Paddle events: `adjustment.created` (`status = 'pending_approval'` -> normalized `unknown`, `payment_events.status = 'ignored'`), then `adjustment.updated` (`action = 'refund'`, `status = 'approved'` -> normalized `payment.refunded`, `payment_events.status = 'processed'`)
     - Expected DB state: `payments.status = 'refunded'`, `payments.refunded_amount_cents = payments.amount_cents`, `payments.refund_id LIKE 'adj_%'`, `entitlements.status = 'revoked'`, `entitlements.revoked_reason = 'refund'`

### Read-Only Verification SQL (verified columns from `0036`–`0048`)

```sql
-- Subscriptions & entitlements (Steps 1–4)
SELECT id, user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, cancel_at_period_end, cancel_at, canceled_at, current_period_end, updated_at
FROM public.billing_subscriptions
WHERE provider = 'paddle' AND livemode = false
ORDER BY updated_at DESC;

SELECT id, user_id, type, menu_id, tier, status, revoked_at, revoked_reason, source, payment_id, subscription_id, updated_at
FROM public.entitlements
ORDER BY updated_at DESC
LIMIT 10;

-- Menu Pass payment & refund state (Step 5)
SELECT id, user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, tax_cents, refunded_amount_cents, refund_id, refund_reason, paid_at, refunded_at
FROM public.payments
WHERE provider = 'paddle' AND livemode = false
ORDER BY created_at DESC;

-- Webhook events ledger (Steps 1–5)
SELECT id, provider, provider_event_id, livemode, status, attempts, last_error, received_at, processed_at, normalized->>'type' AS normalized_type
FROM public.payment_events
WHERE provider = 'paddle' AND livemode = false
ORDER BY received_at DESC
LIMIT 25;
```

### App-Originated Fixture Capture Procedure (`*-app-01.json`)

1. Open Paddle sandbox dashboard -> **Developer Tools -> Notifications -> Notification Logs**.
2. For each lifecycle event triggered by our app / dashboard run (`transaction.completed`, `subscription.created`, `subscription.activated`, `subscription.updated`, `subscription.canceled`, `adjustment.created`, `adjustment.updated`), copy the raw JSON request body.
3. Apply the architect-approved scrub rules before committing:
   - Replace buyer email with `buyer@example.test`
   - Replace buyer name / address / billing details PII with synthetic placeholders (`Test Buyer`, `123 Test St`)
   - Remove or replace any card holder name, card last4, expiry, or payment-method PII with synthetic values (`4242`, `12/2030`)
   - Preserve `custom_data` (`user_id`, `payment_id`, `kind`, `menu_id`), `id`/`event_id`/`event_type`, `status`, `items`, `details.totals`, and `scheduled_change` structure intact
4. Save under `docs/contracts/fixtures/paddle/` using filename pattern `*-app-01.json` (e.g., `transaction-completed-menu-pass-app-01.json`, `subscription-updated-upgrade-app-01.json`, `adjustment-refund-menu-pass-app-01.json`).

- [ ] New matrix scenarios added after first purchase:
  - [ ] Buyer tries `quantity > 1` in overlay -> must be impossible (`allowQuantity: false` in `Paddle.Initialize` / `Checkout.open` AND Paddle price `quantity.minimum === 1, quantity.maximum === 1` enforced by `sync-catalog` and `checkPaddleCatalog.ts`).
  - [ ] Buyer tries to change email in overlay ("Not you? Change") -> must be impossible (`allowLogout: false` in `Paddle.Initialize` / `Checkout.open`).
  - [ ] Home Chef sandbox purchase events observed end-to-end: `transaction.completed`, `subscription.created`, `subscription.activated` all `200 processed`, `billing_subscriptions` active, entitlement granted.
- [ ] **P4 Copy Item (Tax Disclosure):** Pricing copy must state `"plus tax where applicable"` because the Paddle overlay adds tax on top of catalog price (verified on first sandbox purchase: `$4.99 + $0.44 = $5.43`).
- [ ] Prerequisite (`PD4` `custom_data` capture round): runs after `P3-WP02c` and `P3-WP03` (before the sandbox matrix), capturing Menu Pass and Subscription flows through our own checkout so `custom_data.user_id` and `menu_id` are verified on `transaction.*`, `subscription.*`, and `adjustment.*` events (plus simulator-generated chargeback fixture clearly labelled `simulator-generated`).
- [ ] Retry timestamp observation (`P3-WP01d`): during the sandbox matrix, observe the `Paddle-Signature` `ts` timestamp on a real Paddle retry delivery against `DEFAULT_PADDLE_SIGNATURE_TOLERANCE_SECONDS` (`30` seconds) to confirm whether Paddle re-signs retries with a fresh `ts` or reuses the original timestamp.

## Exit gate

- [ ] All simulable scenarios pass and are recorded

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp04.md
