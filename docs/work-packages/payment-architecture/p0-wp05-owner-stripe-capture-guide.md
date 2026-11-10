# P0-WP05 — Owner's Step-by-Step Stripe Sandbox Fixture Capture Guide

- **Plan:** `docs/plans/payment-architecture.md` (P0-WP05 / P2-WP02 / P2-WP10)
- **Work Package Reference:** `docs/work-packages/payment-architecture/p2-wp02-stripe-adapter.md`
- **Audience:** Product Owner
- **Execution Principle:** **Zero Lovable Actions.** The owner triggers sandbox checkouts through the **app's own sandbox checkout UI** (while signed in as a test user) and performs refunds, subscription updates, dispute triggers, and cancellations in the Stripe Dashboard. Raw JSON event payloads are copied from Stripe Workbench into `~/stripe-capture-raw/` (outside the repository); Antigravity performs intake verification and scrubbing before opening a draft PR.
- **Capture Status:** Ready to start once `"PR #39 merged"` is reported.

---

## 1. Environment, Pre-Flight & Pre-Save Checks

Before executing any scenarios:

1. **Switch to Sandbox Account:**
   - In the Stripe Dashboard, click the account switcher dropdown at the top-left corner.
   - Select **Eatae Sandbox**.
   - Verify that the dashboard header displays the **"Test mode"** / **"Sandbox"** badge.
   - **Strict Sandbox Requirement:** All captured events must have `"livemode": false`. Never run capture actions in live mode.

2. **Why Checkouts Must Start From the App (Never Payment Links):**
   - Scenarios **S1, S3, and S5** must be initiated from the **Eatae app's own sandbox checkout flows** while signed in as the owner's test user — **do NOT use standalone Stripe Payment Links**.
   - **Why:** The app's `create-checkout` edge function populates `metadata` (`type: "menu_unlock"`, `menuId` / `menu_id`, `userId` / `user_id`, `menu_title_snapshot` for one-time Menu Pass; `user_id`, `tier`, `billing_cycle`, `context_id` on both the checkout session and `subscription_data.metadata` for subscriptions). Standalone Payment Links omit `client_reference_id` and `metadata`, so the resulting events lack `userId` and `menuId` and fail contract validation.
   - **App Screens for Capture:**
     - **Menu Pass (S1, S5):** Sign in to the app as the owner's test user → open a generated menu at `/menu/:menuId` (or generate a menu on `/` or open one from `/menu`) → trigger the Menu Pass unlock / paywall modal (`PaywallModal`, section heading `"Purchase This Menu Permanently"`; exact trigger button label in the menu view / modal is **UNVERIFIED** until confirmed on screen) → start the one-time Menu Pass checkout.
     - **Home Chef Monthly Subscription (S3):** Sign in to the app as the owner's test user → navigate to `/pricing` (or `/account/billing` or the `PaywallModal` subscription tab) → select the **Monthly** billing cycle toggle and click the checkout CTA on the **Home Chef** plan card (e.g., `"Get Started"` on `/pricing`; exact toggle and button labels on screen are **UNVERIFIED** until confirmed by the owner) → start the subscription checkout.

3. **Pre-Save `"api_version"` Check (Critical):**
   - The app's Stripe webhook endpoint is pinned to API version `"2025-12-15.clover"`.
   - However, **Stripe Workbench displays events formatted in the account's default API version**, which can differ from the webhook endpoint's pinned API version (see [Stripe Docs — API Upgrades](https://docs.stripe.com/upgrades)).
   - **Pre-save check before saving any event JSON:** Verify that the top-level `"api_version"` field in the raw JSON equals `"2025-12-15.clover"`.
   - **Stop Condition:** If `"api_version"` is anything other than `"2025-12-15.clover"` (or `null`), **STOP immediately and report the value to the architect**. **Never hand-edit `"api_version"`** in the JSON.

4. **Event Inspection in Stripe Workbench:**
   - Navigate to **Developers** → **Workbench** (bottom drawer or full page) → **Events** tab (or **Developers** → **Events**, or inspect the webhook delivery payload under **Developers** → **Webhooks** → endpoint deliveries).
   - _(Workbench UI tab layout: UNVERIFIED until owner verifies exact visual layout on screen)_.
   - Click the event row to inspect event details and copy the raw JSON payload without modification.

5. **Scrubbing & Privacy Rules (Performed by Antigravity — Owner Never Edits JSON):**
   - **Owner Rule:** Save the raw JSON from Stripe exactly as copied into `~/stripe-capture-raw/`. **Never edit the JSON manually.** Antigravity runs the deterministic scrubber during intake.
   - **Token-Bearing URLs → Placeholders:** Every signed or token-bearing URL must be replaced with a deterministic placeholder:
     - `receipt_url` → `"https://pay.stripe.com/receipts/<REDACTED>"`
     - `hosted_invoice_url` → `"https://invoice.stripe.com/i/<REDACTED>"`
     - `invoice_pdf` → `"https://pay.stripe.com/invoice/<REDACTED>/pdf"`
     - Checkout Session `url` → `"https://checkout.stripe.com/c/pay/<REDACTED>"`
   - **Client Secrets:** Replace all `client_secret` values (`pi_..._secret_...`, `seti_..._secret_...`, `cs_test_...`) with `"<REDACTED_CLIENT_SECRET>"`.
   - **Customer Email & Name:** Replace the owner's real email address with `"fixture-user@example.test"` and real name with `"fixture-user"`.
   - **Billing Details & Shipping:** Scrub `billing_details` (address, email, name, phone) and `shipping` fields to generic test placeholders (`"fixture-user"`, `"fixture-user@example.test"`, `null` phone/address fields) while preserving structure.
   - **Card Metadata:** Test card `fingerprint` and `last4` (`"4242"`, `"0259"`) **may stay** intact.
   - **Account Identifiers:** Scrub or normalize `acct_...` identifiers consistently across fixtures.
   - **Security Secrets:** **NEVER commit, paste, or log secret API keys (`sk_...`), restricted keys (`rk_...`), webhook signing secrets (`whsec_...`), or live-mode objects (`cs_live_...`, `pi_live_...`)**.

---

## 2. Capture Scenarios (S1 to S8)

### Scenario S1: One-Time Menu Pass Payment (via App Checkout)

- **Action:**
  1. Sign in to the app as the owner's test user.
  2. Open a generated menu (`/menu/:menuId`) and trigger the one-time **Menu Pass** checkout ($4.99 USD / 499 cents) from the app's unlock UI (`PaywallModal`; exact button label **UNVERIFIED**).
  3. Complete Stripe Checkout using test card `4242 4242 4242 4242` with any future MM/YY and any 3-digit CVC.
- **Expected Events:**
  1. `checkout.session.completed`
  2. `payment_intent.succeeded`
  3. `charge.succeeded`
- **Target Raw Files (`~/stripe-capture-raw/`):**
  - `checkout-session-completed-menu-pass.json`
  - `payment-intent-succeeded-menu-pass.json`
  - `charge-succeeded-menu-pass.json`
- **Documentation Citations:**
  - [Stripe Docs — Checkout How It Works](https://docs.stripe.com/payments/checkout/how-checkout-works) (VERIFIED: HTTP 200)
  - [Stripe Docs — Testing Payments](https://docs.stripe.com/testing) (VERIFIED: HTTP 200)

---

### Scenario S2: Full Refund of Menu Pass Payment

- **Action:**
  1. In the Stripe Dashboard (**Eatae Sandbox**), navigate to **Payments**.
  2. Click the payment row created in Scenario S1.
  3. Click **Refund** in the top action bar.
  4. Select **Full refund** ($4.99) with reason "Requested by customer" and confirm.
- **Expected Event:**
  - `charge.refunded`
- **Target Raw File (`~/stripe-capture-raw/`):**
  - `charge-refunded-menu-pass.json`
- **Documentation Citation:**
  - [Stripe Docs — Refunds](https://docs.stripe.com/refunds) (VERIFIED: HTTP 200)

---

### Scenario S3: Home Chef Monthly Subscription (via App Checkout)

- **Action:**
  1. Sign in to the app as the owner's test user.
  2. Navigate to `/pricing` (or `/account/billing`), select the **Monthly** cycle, and start checkout for the **Home Chef** monthly plan ($9.99 USD / 999 cents recurring; exact button label **UNVERIFIED**).
  3. Complete Stripe Checkout using test card `4242 4242 4242 4242` with any future MM/YY and any 3-digit CVC.
- **Expected Events:**
  1. `checkout.session.completed`
  2. `customer.subscription.created`
  3. `invoice.paid`
  4. `invoice.payment_succeeded` _(captured so the adapter's `unknown` event path is tested against a real Stripe payload)_
  5. `charge.succeeded`
- **Target Raw Files (`~/stripe-capture-raw/`):**
  - `checkout-session-completed-subscription.json`
  - `customer-subscription-created-active.json`
  - `invoice-paid-subscription-create.json`
  - `invoice-payment-succeeded-subscription-create.json`
  - `charge-succeeded-subscription.json`
- **Documentation Citation:**
  - [Stripe Docs — Subscriptions Overview](https://docs.stripe.com/billing/subscriptions/overview) (VERIFIED: HTTP 200)

---

### Scenario S4: Refund Subscription's First Payment

- **Action:**
  1. In Dashboard, navigate to **Payments** (or navigate via **Billing** → **Invoices** → click the paid invoice from Scenario S3).
  2. Click the payment/charge corresponding to the first subscription invoice ($9.99).
  3. Click **Refund** → select full refund ($9.99) → confirm refund.
- **Expected Event:**
  - `charge.refunded`
- **Target Raw File (`~/stripe-capture-raw/`):**
  - `charge-refunded-subscription.json`
- **Documentation Citation:**
  - [Stripe Docs — Refunds](https://docs.stripe.com/refunds) (VERIFIED: HTTP 200)

---

### Scenario S5: Dispute on One-Time Payment (via App Checkout)

- **Action:**
  1. Sign in to the app as the owner's test user, open an unlocked/locked menu (`/menu/:menuId`), and start a new one-time **Menu Pass** checkout ($4.99) from the app's unlock UI (exact button label **UNVERIFIED**).
  2. Pay using the official Stripe dispute-triggering test card number:
     `4000 0000 0000 0259`
     with any valid future expiration date and any 3-digit CVC.
  3. In Stripe Test mode, this card automatically generates an immediate dispute upon charge authorization.
- **Expected Event:**
  - `charge.dispute.created`
- **Target Raw File (`~/stripe-capture-raw/`):**
  - `charge-dispute-created.json`
- **Documentation Citations:**
  - [Stripe Docs — Testing Disputes](https://docs.stripe.com/testing#disputes) (VERIFIED: HTTP 200)
  - [Stripe Docs — Disputes](https://docs.stripe.com/disputes) (VERIFIED: HTTP 200)

---

### Scenario S6: Cancel Subscription Immediately

- **Action:**
  1. _(Note: If running Optional Scenario S7 first, run S7 before cancelling the S3 subscription in S6.)_
  2. In Dashboard, navigate to **Billing** → **Subscriptions**.
  3. Click the subscription created in Scenario S3 (`sub_...`).
  4. Click the **Actions** dropdown / overflow menu (`...`) at top right.
  5. Select **Cancel subscription**.
  6. Select **Immediately** (do not select "at period end") and confirm cancellation.
- **Expected Event:**
  - `customer.subscription.deleted`
- **Target Raw File (`~/stripe-capture-raw/`):**
  - `customer-subscription-deleted.json`
- **Documentation Citation:**
  - [Stripe Docs — Cancel Subscriptions](https://docs.stripe.com/billing/subscriptions/cancel) (VERIFIED: HTTP 200)

---

### Scenario S7 (Optional): Upgrade Subscription in Dashboard (Home Chef → Pro Host Monthly)

- **Purpose:** Capture a real `invoice.paid` event with `billing_reason` other than `subscription_create` (e.g., `subscription_update`) plus `customer.subscription.updated`. _(Run before S6 while the S3 subscription is still active.)_
- **Action:**
  1. In the Stripe Dashboard, navigate to **Billing** → **Subscriptions** and open the active subscription from Scenario S3 (`sub_...`).
  2. Click **Actions** → **Update subscription** _(exact Dashboard UI menu/button labels **UNVERIFIED**; owner reports the real labels seen on screen)_.
  3. Replace the **Home Chef** monthly price item with **Pro Host** monthly ($19.99 USD / 1999 cents), select to **bill immediately** / prorate immediately _(exact proration/invoice option label **UNVERIFIED**; owner reports the real label)_, and save the update.
- **Expected Events:**
  1. `customer.subscription.updated`
  2. `invoice.paid` (with `billing_reason` != `"subscription_create"`)
- **Target Raw Files (`~/stripe-capture-raw/`):**
  - `customer-subscription-updated-upgrade.json`
  - `invoice-paid-subscription-update.json`
- **Documentation Citation:**
  - [Stripe Docs — Upgrade and Downgrade Subscriptions](https://docs.stripe.com/billing/subscriptions/change) (VERIFIED: HTTP 200)

---

### Scenario S8 (Optional): Close Dispute (`charge.dispute.closed`)

- **Purpose:** Capture a real `charge.dispute.closed` event from the dispute created in Scenario S5.
- **Action:**
  1. In the Stripe Dashboard, open the disputed payment from Scenario S5 (via **Payments** → **Disputes** or the payment detail page; exact UI navigation labels **UNVERIFIED**).
  2. Click **Counter dispute** / **Submit evidence** _(exact UI label **UNVERIFIED**)_.
  3. Enter `winning_evidence` (or `losing_evidence`) in the test evidence field (e.g., `uncategorized_text`) and submit the evidence right away. In Stripe Test mode, submitting `winning_evidence` immediately transitions the dispute and emits `charge.dispute.closed` with `status: "won"`.
- **Expected Event:**
  - `charge.dispute.closed`
- **Target Raw File (`~/stripe-capture-raw/`):**
  - `charge-dispute-closed-won.json`
- **Documentation Citations:**
  - [Stripe Docs — Testing Disputes (`winning_evidence`)](https://docs.stripe.com/testing#disputes) (VERIFIED: HTTP 200)
  - [Stripe Docs — Responding to Disputes](https://docs.stripe.com/disputes/responding) (VERIFIED: HTTP 200)

---

## 3. File Intake & Scrubbing Workflow

1. **Owner Raw Save Location (Outside Repository):**
   - Create directory `~/stripe-capture-raw/` outside the git repository.
   - Save each raw event JSON copied from Workbench as a plain text `.json` file named after its target fixture (for example, `~/stripe-capture-raw/checkout-session-completed-menu-pass.json`).
   - Do **not** edit any fields. Tell Antigravity the path once files are saved.

2. **Antigravity Intake Sequence (Mirrors Paddle Intake Rules):**
   - **Step 1 — Mapping Table First:** Before writing any files into the repository, Antigravity parses `~/stripe-capture-raw/*.json` and reports a complete mapping table containing:
     `file` | `event id (evt_...)` | `type` | `created` | `api_version` | `livemode` | `entity ids (cs_ / pi_ / ch_ / in_ / sub_ / dp_)` | `expected type` | `match (yes/no)`
   - **Step 2 — Deduplication:** Keep only the first delivery per unique `evt_...` ID.
   - **Step 3 — Automated Scrubbing:** Write scrubbed files into `docs/contracts/fixtures/stripe/` with all token URLs (`receipt_url`, `hosted_invoice_url`, `invoice_pdf`, session `url`), `client_secret`, `billing_details`, `shipping`, and owner email/name (`fixture-user@example.test`, `fixture-user`) scrubbed.
   - **Step 4 — Mandatory Leak Audit (Grep Gate):** Run a strict grep check across `docs/contracts/fixtures/stripe/` for:
     - `sk_`, `rk_`, `whsec_`, `cs_live`, `pi_live`
     - Owner's real email and name
     - Unscrubbed token URLs (`pay.stripe.com/receipts/`, `invoice.stripe.com/i/`, `pay.stripe.com/invoice/`, `checkout.stripe.com/c/pay/`, `_secret_`)
     - **Never commit or merge unscrubbed data.**
   - **Step 5 — Draft Docs PR:** Open a **DRAFT** docs PR containing the scrubbed fixtures and `docs/contracts/fixtures/stripe/README.md` with the fixture inventory table and key-field summary. Wait for the owner's explicit `"PII check OK"` and architect approval before merging.

---

## 4. Fixture Matrix Summary

| Scenario  | Event Type                      | Target Fixture File (`docs/contracts/fixtures/stripe/`)                             | Citation Status                                                 |
| --------- | ------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| S1        | `checkout.session.completed`    | `docs/contracts/fixtures/stripe/checkout-session-completed-menu-pass.json`          | VERIFIED (docs.stripe.com/payments/checkout/how-checkout-works) |
| S1        | `payment_intent.succeeded`      | `docs/contracts/fixtures/stripe/payment-intent-succeeded-menu-pass.json`            | VERIFIED (docs.stripe.com/testing)                              |
| S1        | `charge.succeeded`              | `docs/contracts/fixtures/stripe/charge-succeeded-menu-pass.json`                    | VERIFIED (docs.stripe.com/testing)                              |
| S2        | `charge.refunded`               | `docs/contracts/fixtures/stripe/charge-refunded-menu-pass.json`                     | VERIFIED (docs.stripe.com/refunds)                              |
| S3        | `checkout.session.completed`    | `docs/contracts/fixtures/stripe/checkout-session-completed-subscription.json`       | VERIFIED (docs.stripe.com/billing/subscriptions/overview)       |
| S3        | `customer.subscription.created` | `docs/contracts/fixtures/stripe/customer-subscription-created-active.json`          | VERIFIED (docs.stripe.com/billing/subscriptions/overview)       |
| S3        | `invoice.paid`                  | `docs/contracts/fixtures/stripe/invoice-paid-subscription-create.json`              | VERIFIED (docs.stripe.com/billing/subscriptions/overview)       |
| S3        | `invoice.payment_succeeded`     | `docs/contracts/fixtures/stripe/invoice-payment-succeeded-subscription-create.json` | VERIFIED (docs.stripe.com/billing/subscriptions/overview)       |
| S3        | `charge.succeeded`              | `docs/contracts/fixtures/stripe/charge-succeeded-subscription.json`                 | VERIFIED (docs.stripe.com/testing)                              |
| S4        | `charge.refunded`               | `docs/contracts/fixtures/stripe/charge-refunded-subscription.json`                  | VERIFIED (docs.stripe.com/refunds)                              |
| S5        | `charge.dispute.created`        | `docs/contracts/fixtures/stripe/charge-dispute-created.json`                        | VERIFIED (docs.stripe.com/testing#disputes)                     |
| S6        | `customer.subscription.deleted` | `docs/contracts/fixtures/stripe/customer-subscription-deleted.json`                 | VERIFIED (docs.stripe.com/billing/subscriptions/cancel)         |
| S7 (opt.) | `customer.subscription.updated` | `docs/contracts/fixtures/stripe/customer-subscription-updated-upgrade.json`         | VERIFIED (docs.stripe.com/billing/subscriptions/change)         |
| S7 (opt.) | `invoice.paid`                  | `docs/contracts/fixtures/stripe/invoice-paid-subscription-update.json`              | VERIFIED (docs.stripe.com/billing/subscriptions/change)         |
| S8 (opt.) | `charge.dispute.closed`         | `docs/contracts/fixtures/stripe/charge-dispute-closed-won.json`                     | VERIFIED (docs.stripe.com/disputes/responding)                  |

_(Note: App checkout trigger button labels, Workbench visual layout, and Stripe Dashboard subscription/dispute modal labels are marked UNVERIFIED until the owner confirms the exact visual labels on screen.)_
