# P0-WP05 — Owner's Step-by-Step Stripe Sandbox Fixture Capture Guide

- **Plan:** `docs/plans/payment-architecture.md` (P0-WP05 / P2-WP02 / P2-WP10)
- **Work Package Reference:** `docs/work-packages/payment-architecture/p2-wp02-stripe-adapter.md`
- **Audience:** Product Owner
- **Execution Principle:** **Zero Lovable Actions.** The owner performs sandbox checkouts, refunds, dispute triggers, and cancellations directly in the Stripe Dashboard / Workbench. Real JSON event payloads are copied from Stripe's Workbench and committed to replace synthetic fixtures.
- **Capture Status:** **DO NOT START CAPTURING YET.** The owner starts when the architect gives explicit instructions to begin.

---

## 1. Environment & Pre-Flight Checks

Before executing any scenarios:

1. **Switch to Sandbox Account:**
   - In the Stripe Dashboard, click the account switcher dropdown at the top-left corner.
   - Select **Eatae Sandbox**.
   - Verify that the dashboard header displays the orange **"Test mode"** / **"Sandbox"** badge.
   - **Strict Sandbox Requirement:** All captured events must have `"livemode": false`. Never run capture actions in live mode.

2. **Webhook API Version Pinning:**
   - Stripe Workbench and Webhook endpoints must emit payloads pinned to:
     `"api_version": "2025-12-15.clover"`
   - **Rule:** Keep the `"api_version"` field intact in every fixture file exactly as received. Do not edit or strip this field.

3. **Event Inspection in Stripe Workbench:**
   - Navigate to **Developers** → **Workbench** (bottom drawer or full page) → **Events** tab (or **Developers** → **Events**).
   - _(Workbench UI tab layout: UNVERIFIED until owner verifies exact visual layout on screen)_.
   - Click the event row to inspect event details.
   - Click the **JSON** tab / copy raw JSON payload icon.

4. **Scrubbing & Privacy Rules:**
   - **Customer Email:** Replace real email addresses with `fixture-user@example.test`.
   - **Names / Addresses / Phone Numbers / IPs:** Scrub all personally identifiable information (PII) to generic test values.
   - **Account Identifiers:** Consistently retain or scrub `acct_...` identifiers to a uniform test ID (e.g., `acct_1000000000000001`).
   - **Security Secrets:** **NEVER commit, paste, or log secret API keys (`sk_...`), restricted keys (`rk_...`), or webhook signing secrets (`whsec_...`)**.

---

## 2. Capture Scenarios (S1 to S6)

### Scenario S1: One-Time Menu Pass Payment

- **Action:** Open a Stripe Sandbox Payment Link configured for the one-time Menu Pass ($4.99 USD / 499 cents) from the app's Stripe catalog.
- **Payment Method:** Pay using standard Stripe test card `4242 4242 4242 4242` with any future MM/YY and any 3-digit CVC.
- **Expected Events:**
  1. `checkout.session.completed`
  2. `payment_intent.succeeded`
  3. `charge.succeeded`
- **Capture Path:** In Workbench **Events**, locate each event row, click **JSON**, copy payload.
- **Target Fixtures:**
  - `docs/contracts/fixtures/stripe/checkout-session-completed-menu-pass.json`
  - `docs/contracts/fixtures/stripe/payment-intent-succeeded-menu-pass.json`
  - `docs/contracts/fixtures/stripe/charge-succeeded-menu-pass.json`
- **Documentation Citations:**
  - [Stripe Docs — Payment Links](https://docs.stripe.com/payment-links) (VERIFIED: HTTP 200)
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
- **Capture Path:** In Workbench **Events**, locate the `charge.refunded` event, click **JSON**, copy payload.
- **Target Fixture:**
  - `docs/contracts/fixtures/stripe/charge-refunded-menu-pass.json`
- **Documentation Citation:**
  - [Stripe Docs — Refunds](https://docs.stripe.com/refunds) (VERIFIED: HTTP 200)

---

### Scenario S3: Home Chef Monthly Subscription

- **Action:** Open a Stripe Sandbox Payment Link configured for the recurring Home Chef monthly plan ($9.99 USD / 999 cents recurring).
- **Payment Method:** Pay using standard Stripe test card `4242 4242 4242 4242` with any future MM/YY and any 3-digit CVC.
- **Expected Events:**
  1. `checkout.session.completed`
  2. `customer.subscription.created`
  3. `invoice.paid`
- **Capture Path:** In Workbench **Events**, locate each event row, click **JSON**, copy payload.
- **Target Fixtures:**
  - `docs/contracts/fixtures/stripe/checkout-session-completed-subscription.json`
  - `docs/contracts/fixtures/stripe/customer-subscription-created-active.json`
  - `docs/contracts/fixtures/stripe/invoice-paid-subscription-create.json`
- **Documentation Citation:**
  - [Stripe Docs — Subscriptions Overview](https://docs.stripe.com/billing/subscriptions/overview) (VERIFIED: HTTP 200)

---

### Scenario S4: Refund Subscription's First Payment

- **Action:**
  1. In Dashboard, navigate to **Payments** (or navigate via **Billing** → **Invoices** → click the paid invoice from Scenario S3).
  2. Click the payment/charge corresponding to the first subscription invoice.
  3. Click **Refund** → select full refund ($9.99) → confirm refund.
- **Expected Event:**
  - `charge.refunded`
- **Capture Path:** In Workbench **Events**, locate the `charge.refunded` event for the subscription payment, click **JSON**, copy payload.
- **Target Fixture:**
  - `docs/contracts/fixtures/stripe/charge-refunded-subscription.json`
- **Documentation Citation:**
  - [Stripe Docs — Refunds](https://docs.stripe.com/refunds) (VERIFIED: HTTP 200)

---

### Scenario S5: Dispute on One-Time Payment (Chargeback Simulation)

- **Action:**
  1. Open a Payment Link for a one-time purchase ($4.99).
  2. Pay using the official Stripe dispute-triggering test card number:
     `4000 0000 0000 0259`
     with any valid future expiration date and any 3-digit CVC.
  3. In Stripe Test mode, this card automatically generates an immediate dispute upon charge authorization.
- **Expected Event:**
  - `charge.dispute.created`
- **Capture Path:** In Workbench **Events**, locate the `charge.dispute.created` event, click **JSON**, copy payload.
- **Target Fixture:**
  - `docs/contracts/fixtures/stripe/charge-dispute-created.json`
- **Documentation Citations:**
  - [Stripe Docs — Testing Disputes](https://docs.stripe.com/testing#disputes) (VERIFIED: HTTP 200)
  - [Stripe Docs — Disputes](https://docs.stripe.com/disputes) (VERIFIED: HTTP 200)

---

### Scenario S6: Cancel Subscription Immediately

- **Action:**
  1. In Dashboard, navigate to **Billing** → **Subscriptions**.
  2. Click the subscription created in Scenario S3 (`sub_...`).
  3. Click the **Actions** dropdown / overflow menu (`...`) at top right.
  4. Select **Cancel subscription**.
  5. Select **Immediately** (do not select "at period end") and confirm cancellation.
- **Expected Event:**
  - `customer.subscription.deleted`
- **Capture Path:** In Workbench **Events**, locate the `customer.subscription.deleted` event, click **JSON**, copy payload.
- **Target Fixture:**
  - `docs/contracts/fixtures/stripe/customer-subscription-deleted.json`
- **Documentation Citation:**
  - [Stripe Docs — Cancel Subscriptions](https://docs.stripe.com/billing/subscriptions/cancel) (VERIFIED: HTTP 200)

---

## 3. Fixture Matrix Summary

| Scenario | Event Type                      | Target Fixture File                                                           | Citation Status                                           |
| -------- | ------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------- |
| S1       | `checkout.session.completed`    | `docs/contracts/fixtures/stripe/checkout-session-completed-menu-pass.json`    | VERIFIED (docs.stripe.com/payment-links)                  |
| S1       | `payment_intent.succeeded`      | `docs/contracts/fixtures/stripe/payment-intent-succeeded-menu-pass.json`      | VERIFIED (docs.stripe.com/testing)                        |
| S1       | `charge.succeeded`              | `docs/contracts/fixtures/stripe/charge-succeeded-menu-pass.json`              | VERIFIED (docs.stripe.com/testing)                        |
| S2       | `charge.refunded`               | `docs/contracts/fixtures/stripe/charge-refunded-menu-pass.json`               | VERIFIED (docs.stripe.com/refunds)                        |
| S3       | `checkout.session.completed`    | `docs/contracts/fixtures/stripe/checkout-session-completed-subscription.json` | VERIFIED (docs.stripe.com/billing/subscriptions/overview) |
| S3       | `customer.subscription.created` | `docs/contracts/fixtures/stripe/customer-subscription-created-active.json`    | VERIFIED (docs.stripe.com/billing/subscriptions/overview) |
| S3       | `invoice.paid`                  | `docs/contracts/fixtures/stripe/invoice-paid-subscription-create.json`        | VERIFIED (docs.stripe.com/billing/subscriptions/overview) |
| S4       | `charge.refunded`               | `docs/contracts/fixtures/stripe/charge-refunded-subscription.json`            | VERIFIED (docs.stripe.com/refunds)                        |
| S5       | `charge.dispute.created`        | `docs/contracts/fixtures/stripe/charge-dispute-created.json`                  | VERIFIED (docs.stripe.com/testing#disputes)               |
| S6       | `customer.subscription.deleted` | `docs/contracts/fixtures/stripe/customer-subscription-deleted.json`           | VERIFIED (docs.stripe.com/billing/subscriptions/cancel)   |

_(Note: Workbench visual layout: UNVERIFIED until owner verifies exact visual layout on screen)_
