# P0-WP05 — Owner's Step-by-Step Stripe Sandbox Fixture Capture Guide

- **Plan:** `docs/plans/payment-architecture.md` (P0-WP05 / P2-WP02 / P2-WP10)
- **Work Package Reference:** `docs/work-packages/payment-architecture/p2-wp02-stripe-adapter.md`
- **Audience:** Product Owner
- **Execution Principle:** **Zero Lovable Actions.** The owner triggers sandbox checkouts through the **app's own sandbox checkout UI** (while signed in on test account B) and performs refunds, subscription updates, dispute triggers, and cancellations in the app and Stripe Dashboard. Events are delivered automatically over a temporary Cloudflare Quick Tunnel (`cloudflared tunnel --url http://127.0.0.1:8787`) to a local receiver script (`~/stripe-capture-tools/receiver.py`) that writes exact raw delivery bytes to `~/stripe-capture-raw/clover/` (outside the repository). The owner never copies or edits JSON by hand.
- **Capture Status:** Ready to run with active tunnel destination.

---

## 1. Automatic Local Capture Architecture & Pre-Flight Setup

### 1.1 Why Automatic Webhook Capture Replaces Manual Workbench Copy

- **Pass-1 Finding (VERIFIED):** Copying from Stripe Workbench's "Event data" pane copies only `event.data` (`{"object": {...}, "previous_attributes": ...}`) without the outer Stripe Event envelope (`id`, `type`, `api_version`, `created`, `livemode`), and reflects the account/Workbench view version rather than a pinned webhook endpoint delivery.
- **Automatic Capture Solution:** Antigravity runs a local HTTP receiver bound only to `127.0.0.1:8787` (`~/stripe-capture-tools/receiver.py`) exposed via an account-less Cloudflare Quick Tunnel (`cloudflared tunnel --url http://127.0.0.1:8787`).
  - **Documentation Citation:** [Cloudflare Tunnel — Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) (VERIFIED: HTTP 200; no Cloudflare account required).
- **Receiver Safeguards (`~/stripe-capture-tools/receiver.py`):**
  - Binds strictly to `127.0.0.1:8787` and accepts `POST` on any path.
  - Caps request body size at **1 MB** (`1048576` bytes) and responds `200 {"received":true}` immediately.
  - Writes the exact raw body bytes to `~/stripe-capture-raw/clover/<evt_id>__<type>.json` and request headers to `~/stripe-capture-raw/clover/<evt_id>__<type>.headers.json`.
  - Keeps only the **first delivery** per unique `evt_...` ID.
  - Writes only inside `~/stripe-capture-raw/clover/`, never executes or interprets payload content, and stores no signing secret.
  - Prints one summary line per delivery: `<iso_time> <evt_id> <type> <api_version>`.

### 1.2 Stripe Temporary Webhook Destination Setup (Performed by Owner)

1. In the Stripe Dashboard, confirm the account switcher is set to **Eatae Sandbox** (**Test mode** / **Sandbox** badge visible; all events must have `"livemode": false`).
2. Open **Workbench** → **Webhooks** → **Create new destination** _(exact Workbench tab path: UNVERIFIED)_.
3. Configure the destination:
   - **Name:** `Eatae capture (temporary)`
   - **API version:** Explicitly select **`2025-12-15.clover`**.
   - **Events on the account (12 event types):**
     1. `checkout.session.completed`
     2. `checkout.session.async_payment_succeeded`
     3. `checkout.session.async_payment_failed`
     4. `checkout.session.expired`
     5. `customer.subscription.created`
     6. `customer.subscription.updated`
     7. `customer.subscription.deleted`
     8. `invoice.paid`
     9. `invoice.payment_succeeded`
     10. `charge.refunded`
     11. `charge.dispute.created`
     12. `charge.dispute.closed`
   - **Endpoint URL:** `<tunnel-url>/stripe` (for the active session: `https://preparation-monroe-univ-murphy.trycloudflare.com/stripe`).
4. **Secret Hygiene:** Do **not** copy or paste the webhook signing secret (`whsec_...`). The local capture receiver does not use or store it.

### 1.3 Why Checkouts Must Start From the App (Never Payment Links)

- Scenarios **S1, S3, and S5** must be initiated from the **Eatae app's own sandbox checkout flows** while signed in as test user **account B** — **do NOT use standalone Stripe Payment Links**.
- **Why:** The app's `create-checkout` edge function populates `metadata` (`type: "menu_unlock"`, `menuId`, `menu_id`, `userId`, `user_id`, `menu_title_snapshot` for one-time Menu Pass; `user_id`, `tier`, `billing_cycle`, `context_id` on both the checkout session and `subscription_data.metadata` for subscriptions). Standalone Payment Links omit `client_reference_id` and `metadata`, so the resulting events lack `userId` and `menuId` and fail contract validation.
- **Owner Finding — In-App Plan Change Portal Error (VERIFIED):**
  - Attempting an in-app subscription plan change via the Stripe Billing Portal (`customer-portal` edge function using `flow_data.type = "subscription_update_confirm"`) fails when the Stripe Customer Portal configuration does not list the target price under `features[subscription_update][products]` (`"does not include the price in its features[subscription_update][products]"`).
  - Consequently, **Scenario S7 runs from the Stripe Dashboard** (**Actions** → **Update subscription**).
  - **Configuration Fix:** Add the Eatae subscription products and prices (`home_chef` and `pro_host`, monthly and annual) to the Stripe Customer Portal configuration in the Stripe Dashboard (**Settings** → **Billing** → **Customer portal** → **Subscriptions** — _exact Dashboard path UNVERIFIED_), and mirror this configuration to live mode before Stripe go-live.

---

## 2. Capture Scenarios Execution Order (Account B)

Run the scenarios in the exact sequence below (**S1 → S2 → S3 → S7 → S9 → S4 → S6 → S5 → S8**).
After completing each scenario, write **`"S<n> done"`** in chat. Antigravity will immediately list the newly captured files (`evt_id`, `type`, `api_version`) and alert you if any expected event type did not arrive.

### Scenario S1: One-Time Menu Pass Payment (via App Checkout)

- **Action:**
  1. Sign in to the app on **account B**.
  2. Open a generated menu (`/menu/:menuId`) and start the one-time **Menu Pass** checkout ($4.99 USD / 499 cents) from `PaywallModal` _(exact trigger button label: UNVERIFIED)_.
  3. Complete Stripe Checkout using test card `4242 4242 4242 4242` (any future MM/YY, any 3-digit CVC).
- **Expected Events at Receiver:**
  - `checkout.session.completed`
- **Target Scrubbed Fixture:**
  - `docs/contracts/fixtures/stripe/checkout-session-completed-menu-pass.json`
- **Documentation Citations:**
  - [Stripe Docs — Checkout How It Works](https://docs.stripe.com/payments/checkout/how-checkout-works) (VERIFIED: HTTP 200)
  - [Stripe Docs — Testing Payments](https://docs.stripe.com/testing) (VERIFIED: HTTP 200)

---

### Scenario S2: Full Refund of Menu Pass Payment

- **Action:**
  1. In the Stripe Dashboard (**Eatae Sandbox**), navigate to **Payments**.
  2. Click the $4.99 Menu Pass payment created in Scenario S1.
  3. Click **Refund** → select **Full refund** ($4.99) with reason "Requested by customer" → confirm.
- **Expected Event at Receiver:**
  - `charge.refunded`
- **Target Scrubbed Fixture:**
  - `docs/contracts/fixtures/stripe/charge-refunded-menu-pass.json`
- **Documentation Citation:**
  - [Stripe Docs — Refunds](https://docs.stripe.com/refunds) (VERIFIED: HTTP 200)

---

### Scenario S3: Home Chef MONTHLY Subscription (via App Checkout)

- **Action:**
  1. Sign in to the app on **account B**.
  2. Navigate to `/pricing` (or `/account/billing`), select the **Monthly** billing cycle toggle, and start checkout for the **Home Chef Monthly** plan ($9.99 USD / 999 cents recurring; `price_1UXuf9FuRDRxvkauLjVfbNB2`; _exact toggle/button label: UNVERIFIED_).
  3. Complete Stripe Checkout using test card `4242 4242 4242 4242`.
- **Expected Events at Receiver:**
  1. `checkout.session.completed`
  2. `customer.subscription.created`
  3. `invoice.paid`
  4. `invoice.payment_succeeded` _(captured to test the `unknown` event path with a real payload)_
- **Target Scrubbed Fixtures:**
  - `docs/contracts/fixtures/stripe/checkout-session-completed-subscription.json`
  - `docs/contracts/fixtures/stripe/customer-subscription-created-active.json`
  - `docs/contracts/fixtures/stripe/invoice-paid-subscription-create.json`
  - `docs/contracts/fixtures/stripe/invoice-payment-succeeded-subscription-create.json`
- **Documentation Citation:**
  - [Stripe Docs — Subscriptions Overview](https://docs.stripe.com/billing/subscriptions/overview) (VERIFIED: HTTP 200)

---

### Scenario S7: Upgrade Subscription in Dashboard (Home Chef Monthly → Pro Host Monthly)

- **Action:**
  1. In the Stripe Dashboard, navigate to **Billing** → **Subscriptions** and open the active subscription created in Scenario S3 (`sub_...`).
  2. Click **Actions** → **Update subscription** _(exact Dashboard UI labels: UNVERIFIED)_.
  3. Change the product/price from **Home Chef Monthly** ($9.99) to **Pro Host Monthly** ($19.99 USD / 1999 cents), select to **bill immediately** / prorate immediately _(exact proration/invoice option label: UNVERIFIED)_, and confirm.
- **Expected Events at Receiver:**
  1. `customer.subscription.updated`
  2. `invoice.paid` (with `billing_reason` != `"subscription_create"`)
  3. `invoice.payment_succeeded`
- **Target Scrubbed Fixtures:**
  - `docs/contracts/fixtures/stripe/customer-subscription-updated-upgrade.json`
  - `docs/contracts/fixtures/stripe/invoice-paid-subscription-update.json`
- **Documentation Citation:**
  - [Stripe Docs — Upgrade and Downgrade Subscriptions](https://docs.stripe.com/billing/subscriptions/change) (VERIFIED: HTTP 200)

---

### Scenario S9: Cancel Subscription in the App at Period End

- **Action:**
  1. In the Eatae app (signed in on **account B**), navigate to `/account/billing` _(exact cancel button label: UNVERIFIED)_.
  2. Trigger subscription cancellation through the app's billing portal flow so the subscription is scheduled to cancel at period end (`cancel_at_period_end: true`).
- **Expected Event at Receiver:**
  - `customer.subscription.updated` (with `cancel_at_period_end: true`)
- **Target Scrubbed Fixture:**
  - `docs/contracts/fixtures/stripe/customer-subscription-updated-cancel-scheduled.json`
- **Documentation Citation:**
  - [Stripe Docs — Cancel Subscriptions](https://docs.stripe.com/billing/subscriptions/cancel) (VERIFIED: HTTP 200)

---

### Scenario S4: Refund Subscription Payment

- **Action:**
  1. In the Stripe Dashboard, navigate to **Payments** (or **Billing** → **Invoices**).
  2. Open the subscription charge from Scenario S3 (or S7) and click **Refund** → select full refund → confirm.
- **Expected Event at Receiver:**
  - `charge.refunded`
- **Target Scrubbed Fixture:**
  - `docs/contracts/fixtures/stripe/charge-refunded-subscription.json`
- **Documentation Citation:**
  - [Stripe Docs — Refunds](https://docs.stripe.com/refunds) (VERIFIED: HTTP 200)

---

### Scenario S6: Cancel Subscription Immediately in Dashboard

- **Action:**
  1. In the Stripe Dashboard, navigate to **Billing** → **Subscriptions** and open the subscription (`sub_...`).
  2. If the subscription is still active, click **Actions** → **Cancel subscription** → select **Immediately** → confirm. _(Note: If the legacy webhook already canceled the subscription during S4, `customer.subscription.deleted` will have already arrived at the receiver during S4.)_
- **Expected Event at Receiver:**
  - `customer.subscription.deleted`
- **Target Scrubbed Fixture:**
  - `docs/contracts/fixtures/stripe/customer-subscription-deleted.json`
- **Documentation Citation:**
  - [Stripe Docs — Cancel Subscriptions](https://docs.stripe.com/billing/subscriptions/cancel) (VERIFIED: HTTP 200)

---

### Scenario S5: Dispute on One-Time Payment (via App Checkout)

- **Action:**
  1. Sign in to the app on **account B**, open a generated menu (`/menu/:menuId`), and start a one-time **Menu Pass** checkout ($4.99) from `PaywallModal` _(exact button label: UNVERIFIED)_.
  2. Pay using the Stripe dispute-triggering test card:
     `4000 0000 0000 0259`
     (any future MM/YY, any 3-digit CVC).
- **Expected Events at Receiver:**
  - `checkout.session.completed`
  - `charge.dispute.created`
- **Target Scrubbed Fixture:**
  - `docs/contracts/fixtures/stripe/charge-dispute-created.json`
- **Documentation Citations:**
  - [Stripe Docs — Testing Disputes](https://docs.stripe.com/testing#disputes) (VERIFIED: HTTP 200)
  - [Stripe Docs — Disputes](https://docs.stripe.com/disputes) (VERIFIED: HTTP 200)

---

### Scenario S8: Close Dispute (`charge.dispute.closed`)

- **Action:**
  1. In the Stripe Dashboard, open the disputed payment from Scenario S5 (via **Payments** → **Disputes** or the payment detail page; _exact UI navigation labels: UNVERIFIED_).
  2. Click **Counter dispute** / **Submit evidence** _(exact UI label: UNVERIFIED)_.
  3. Enter `winning_evidence` in the test evidence field and submit immediately.
- **Expected Event at Receiver:**
  - `charge.dispute.closed`
- **Target Scrubbed Fixture:**
  - `docs/contracts/fixtures/stripe/charge-dispute-closed-won.json`
- **Documentation Citations:**
  - [Stripe Docs — Testing Disputes (`winning_evidence`)](https://docs.stripe.com/testing#disputes) (VERIFIED: HTTP 200)
  - [Stripe Docs — Responding to Disputes](https://docs.stripe.com/disputes/responding) (VERIFIED: HTTP 200)

---

## 3. Teardown, Intake Verification & Scrubbing Workflow

1. **Tunnel & Receiver Teardown (`"capture done"`):**
   - When the owner writes **`"capture done"`**, Antigravity stops `cloudflared` and `receiver.py`, verifies nothing is listening on port `8787` (`lsof -i :8787` and `pgrep cloudflared`), and instructs the owner to **disable** the `"Eatae capture (temporary)"` destination in Stripe Workbench.
2. **Intake Mapping Table:**
   - Antigravity runs the intake check across `~/stripe-capture-raw/clover/*.json` and outputs the mapping table:
     `file` | `evt_id` | `type` | `created` | `api_version` | `livemode` | `entity_ids` | `expected_type` | `match`
   - Every file must have `"api_version": "2025-12-15.clover"` and `"livemode": false`; any deviation is reported immediately.
3. **Deterministic Scrubbing (Performed by Antigravity — Owner Never Edits JSON):**
   - Scrub all token-bearing URLs (`receipt_url` → `"https://pay.stripe.com/receipts/<REDACTED>"`, `hosted_invoice_url` → `"https://invoice.stripe.com/i/<REDACTED>"`, `invoice_pdf` → `"https://pay.stripe.com/invoice/<REDACTED>/pdf"`, checkout session `url` → `"https://checkout.stripe.com/c/pay/<REDACTED>"`).
   - Scrub `client_secret` → `"<REDACTED_CLIENT_SECRET>"`.
   - Scrub `billing_details`, `shipping`, and customer email/name (`"fixture-user@example.test"`, `"fixture-user"`). Card `fingerprint` and `last4` may stay.
4. **Mandatory Leak Audit (Grep Gate) & Draft PR:**
   - Grep across `docs/contracts/fixtures/stripe/` for `sk_`, `rk_`, `whsec_`, `cs_live`, `pi_live`, owner's real email/name, and unscrubbed token URLs.
   - Open a **DRAFT** docs PR with the scrubbed fixtures and `docs/contracts/fixtures/stripe/README.md`. Never merge unscrubbed data.

---

## 4. Fixture Matrix Summary (Monthly Subscription Plan)

| Scenario | Event Type                      | Target Fixture File (`docs/contracts/fixtures/stripe/`)                              | Citation Status                                                 |
| -------- | ------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| S1       | `checkout.session.completed`    | `docs/contracts/fixtures/stripe/checkout-session-completed-menu-pass.json`           | VERIFIED (docs.stripe.com/payments/checkout/how-checkout-works) |
| S2       | `charge.refunded`               | `docs/contracts/fixtures/stripe/charge-refunded-menu-pass.json`                      | VERIFIED (docs.stripe.com/refunds)                              |
| S3       | `checkout.session.completed`    | `docs/contracts/fixtures/stripe/checkout-session-completed-subscription.json`        | VERIFIED (docs.stripe.com/billing/subscriptions/overview)       |
| S3       | `customer.subscription.created` | `docs/contracts/fixtures/stripe/customer-subscription-created-active.json`           | VERIFIED (docs.stripe.com/billing/subscriptions/overview)       |
| S3       | `invoice.paid`                  | `docs/contracts/fixtures/stripe/invoice-paid-subscription-create.json`               | VERIFIED (docs.stripe.com/billing/subscriptions/overview)       |
| S3       | `invoice.payment_succeeded`     | `docs/contracts/fixtures/stripe/invoice-payment-succeeded-subscription-create.json`  | VERIFIED (docs.stripe.com/billing/subscriptions/overview)       |
| S7       | `customer.subscription.updated` | `docs/contracts/fixtures/stripe/customer-subscription-updated-upgrade.json`          | VERIFIED (docs.stripe.com/billing/subscriptions/change)         |
| S7       | `invoice.paid`                  | `docs/contracts/fixtures/stripe/invoice-paid-subscription-update.json`               | VERIFIED (docs.stripe.com/billing/subscriptions/change)         |
| S9       | `customer.subscription.updated` | `docs/contracts/fixtures/stripe/customer-subscription-updated-cancel-scheduled.json` | VERIFIED (docs.stripe.com/billing/subscriptions/cancel)         |
| S4       | `charge.refunded`               | `docs/contracts/fixtures/stripe/charge-refunded-subscription.json`                   | VERIFIED (docs.stripe.com/refunds)                              |
| S6       | `customer.subscription.deleted` | `docs/contracts/fixtures/stripe/customer-subscription-deleted.json`                  | VERIFIED (docs.stripe.com/billing/subscriptions/cancel)         |
| S5       | `charge.dispute.created`        | `docs/contracts/fixtures/stripe/charge-dispute-created.json`                         | VERIFIED (docs.stripe.com/testing#disputes)                     |
| S8       | `charge.dispute.closed`         | `docs/contracts/fixtures/stripe/charge-dispute-closed-won.json`                      | VERIFIED (docs.stripe.com/disputes/responding)                  |
