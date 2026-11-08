# P0-WP05 — Owner's Step-by-Step Paddle Sandbox Fixture Capture Guide

- **Plan:** `docs/plans/payment-architecture.md` (section 7, Phase 0)
- **Work Package Reference:** `docs/work-packages/payment-architecture/p0-wp05-paddle-fixtures.md`
- **Audience:** Product Owner
- **Execution Principle:** **Zero Lovable Actions.** The already-deployed Spike A function (`payment-webhook`) handles HTTP delivery automatically. The owner copies raw JSON payloads directly from Paddle's sandbox dashboard. No secret configuration or capture build in Lovable is needed.

---

## 1. Overview & Objective

To build the Paddle adapter and contract tests with exact fidelity, we capture real JSON webhook payloads from the Paddle Billing Sandbox.

- **Required Fixture Count:** Exactly **10 real fixture files** resulting from 8 required lifecycle scenarios (Scenarios 1, 2, 3, 5, 6, 7, 8, and 10).
- **Target Fixture Directory:** `docs/contracts/fixtures/paddle/`
- **Failure Recovery:** If any scenario fails or an event payload cannot be captured, the owner notes the gap in the work package notes, re-attempts the scenario with a fresh test transaction or subscription, and does not proceed to P2-WP03 deployment until all 10 required fixtures are committed and verified.
- **Strict Security Guardrail:** **Never paste `pdl_ntfset_` (notification webhook secret) or `pdl_sdbx_apikey_` (sandbox API key) values into any agent, document, or chat.**

---

## 2. Infrastructure & Delivery Mechanism (Zero Lovable Actions)

Paddle provides an Event log for all sandbox events, and optionally delivers them to a webhook destination URL:

```mermaid
flowchart LR
    A["Paddle Sandbox Dashboard<br/>(Owner clicks)"] -->|"Webhook POST (optional)"| B["Deployed Spike A Endpoint<br/>/functions/v1/payment-webhook/paddle<br/>(returns 200 OK)"]
    A -->|"Events (left menu) → Event log"| C["Owner copies raw JSON"]
    C -->|"Paste to Antigravity"| D["Antigravity Scrubs PII"]
    D -->|"docs/contracts/fixtures/paddle/"| E["Committed Test Fixtures"]
```

### Evidence That the Deployed Spike Is Sufficient

The Spike A edge function is already live on the hosted platform and accepts Paddle webhooks with HTTP 200 OK without requiring authentication:

1. **`supabase/config.toml` (lines 88–89):**
   ```toml
   [functions.payment-webhook]
   verify_jwt = false
   ```
2. **`supabase/functions/payment-webhook/handler.ts` (lines 103–117):**
   ```typescript
   return new Response(
     JSON.stringify({
       ok: true,
       version: SPIKE_VERSION,
       provider,
       source,
       pathname,
       bodyLength: rawBodyBytes.length,
       bodySha256,
     }),
     { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
   );
   ```
3. **Spike A Record (`docs/work-packages/payment-architecture/p0-wp03-webhook-path-spike.md`):**
   Confirmed that `POST https://<project-ref>.supabase.co/functions/v1/payment-webhook/paddle` returns HTTP 200 OK.

Therefore, **no Lovable build mode, secret addition, or temporary capture deployment is required.** Manual Lovable actions are **None**.

---

## 3. Seeded Sandbox Catalog Reference & Step 0 Verification

### Step 0: Catalog ID Verification (Open Item 11)

> [!IMPORTANT]
> **Pre-execution Gate:** Before executing any checkout or dashboard scenario below, sign in to the **Paddle Sandbox Dashboard** (`https://sandbox-vendors.paddle.com`), navigate to **Catalog** → **Products**, and verify that the 5 product and price IDs in Paddle match the seeded IDs in the table below exactly.
>
> If any product ID (`pro_...`) or price ID (`pri_...`) differs from this table, **STOP IMMEDIATELY**, do not proceed with capture, and report the difference to Antigravity.

The sandbox catalog is seeded in the database (`supabase/seeds/01_payment_foundation.sql`). **Do not create any new products or prices in Paddle.** Use only these verified entities:

| Product Name  | Internal Plan Key        | Product ID                       | Price ID                         | Billing Type | Amount (USD) |
| :------------ | :----------------------- | :------------------------------- | :------------------------------- | :----------- | :----------: |
| **Menu Pass** | `menu_pass`              | `pro_01m6jj4090tzjcb8f367qyrxzg` | `pri_01m6jmyx4dzt8jm95ddzf49ete` | One-off      |    $4.99     |
| **Home Chef** | `subscription.home_chef` | `pro_01m6jmvmbrdjwpdwf9vc1nzye1` | `pri_01m6jn1q648sj4h0r3shh82ywz` | Monthly      |    $9.99     |
| **Home Chef** | `subscription.home_chef` | `pro_01m6jmvmbrdjwpdwf9vc1nzye1` | `pri_01m6jn43je4f4tdzgxwcyrq6rd` | Annual       |    $99.00    |
| **Pro Host**  | `subscription.pro_host`  | `pro_01m6jmwrzqca9ex0qdwz5b1wx6` | `pri_01m6jn6rfrr23dv49zhf8nhvb0` | Monthly      |    $19.99    |
| **Pro Host**  | `subscription.pro_host`  | `pro_01m6jmwrzqca9ex0qdwz5b1wx6` | `pri_01m6jn84ajzmm2ags5vsrzve52` | Annual       |   $199.00    |

---

## 4. Paddle Test Cards & Documentation References

All sandbox testing uses Paddle's officially documented test cards and developer flows:

- **Paddle Test Cards Documentation:**
  [Paddle Docs — Credit and debit cards: Test cards](https://developer.paddle.com/concepts/payment-methods/credit-debit-cards#test-cards)
  - `4242 4242 4242 4242` (Expiry: any future date, CVV: any 3 digits) — **Success**.
  - `4000 0000 0000 0002` — **Generic Decline** (used for failed checkout test).
  - `4000 0027 6000 3184` — **Succeeds initial charge, declines recurring renewals**.
- **Checkout & Transactions:**
  - [Creating Transactions](https://developer.paddle.com/build/transactions/create-transaction)
  - [Payment Links](https://developer.paddle.com/build/checkout/payment-links)
- **Subscription Lifecycle:**
  - [Subscription Overview](https://developer.paddle.com/build/subscriptions/overview)
  - [Update Subscriptions](https://developer.paddle.com/build/subscriptions/update-subscriptions)
  - [Cancel Subscriptions](https://developer.paddle.com/build/subscriptions/cancel-subscriptions)
  - [Pause & Resume Subscriptions](https://developer.paddle.com/build/subscriptions/pause-resume-subscriptions)
- **Refunds & Adjustments:**
  - [Issue Refund](https://developer.paddle.com/build/transactions/issue-refund)
  - [Adjustments Overview](https://developer.paddle.com/concepts/adjustments/overview)
- **Webhooks & Event Log:**
  - [Webhooks Overview](https://developer.paddle.com/webhooks/overview)
  - [Create Destination](https://developer.paddle.com/webhooks/create-destination)
  - [Event Log & Testing](https://developer.paddle.com/webhooks/test-webhooks#event-log)

---

## 5. Non-Developer Click Paths to Open Sandbox Checkout

Do **not** follow Paddle "Get Started" steps 02 to 04 or any automated AI prompts. Use either of these standard manual paths:

### Path 1: Default Payment Link (via Catalog)

_Reference: [Paddle Docs — Payment links](https://developer.paddle.com/build/checkout/payment-links)_

1. Sign in to the **Paddle Sandbox Dashboard** at `https://sandbox-vendors.paddle.com`.
2. In the left navigation menu, click **Catalog** → **Products**.
3. Click the target product (e.g., **Menu Pass** or **Home Chef**).
4. In the **Prices** table, locate the target price row (e.g., `$4.99` or `$9.99`).
5. Click the three dots `...` (or **Actions**) on the right side of the price row, then select **Copy payment link** (or **Share payment link**).
6. Open a new incognito browser window and paste the copied URL (`https://sandbox-checkout.paddle.com/...`) to open the checkout page.
   _(Note: Paddle-hosted payment links on `paddle.com` do not require website/domain approval; domain approval is only required when embedding inline Paddle.js checkout overlays on external websites)._

### Path 2: Transaction Link (via Transactions)

_Reference: [Paddle Docs — Create transaction](https://developer.paddle.com/build/transactions/create-transaction)_

1. In the left navigation menu, click **Transactions**.
2. Click **Create transaction** (top-right button).
3. Under **Customer details**, enter a disposable throwaway email (e.g., `test-capture-01@example.test`).
4. Under **Items**, click **Add price** and choose the pre-existing price (e.g., Menu Pass `pri_01m6jmyx4dzt8jm95ddzf49ete`).
5. Click **Save** or **Create transaction**.
6. On the transaction summary screen, click **Checkout link** (or **Copy checkout URL**).
7. Paste into a browser window to complete checkout.

---

## 6. Step-by-Step Execution Guide

### Step A: Check Event Log or Configure Notification Destination (Conditional)

_Reference: [Paddle Docs — Event Log](https://developer.paddle.com/webhooks/test-webhooks#event-log) & [Create Destination](https://developer.paddle.com/webhooks/create-destination)_

> [!NOTE]
> **Dashboard Location (UNVERIFIED):** Look for **Events** in the left menu; if the path differs, tell the owner to report the real menu labels to Antigravity. (Current Paddle documentation references the path as Paddle > Events > Simulations [UNVERIFIED]).
>
> **Conditional Check:** After Scenario 1, open Events in the left menu. If the transaction events are listed with copyable JSON, continue without a destination. If not, do the destination fallback below, then repeat Scenario 1.
>
> 1. In Paddle Sandbox, navigate to **Events** in the left menu (or **Events** → **Simulations** / **Event log** [UNVERIFIED]).
> 2. If recent test events appear and allow clicking to view the event and copy raw JSON, you can capture all payloads directly from the Event log without configuring a destination.
> 3. If the Event log is empty or Paddle requires an active destination to record event bodies in your sandbox, configure a destination as follows:
>    - Navigate to **Notifications** (under **Developer tools** [UNVERIFIED]) → **New destination**.
>    - Set **URL** to: `https://<project-ref>.supabase.co/functions/v1/payment-webhook/paddle`
>    - Set **Notification type** to **Webhook**, select **All events**, and save. The deployed Spike A endpoint will acknowledge deliveries with `200 OK`.

---

### Step B: Execute the Scenarios and Copy Payloads

Follow these scenarios in sequence. For each scenario:

1. Perform the documented action.
2. Navigate to **Events** in the left menu (or **Events** → **Event log**).
3. Find the emitted event, click **Copy JSON**, and paste the full JSON object to Antigravity.

|    #    | Scenario                     | Expected event(s)            | Fixture file(s)                                 | Required/Optional                                          |
| :-----: | :--------------------------- | :--------------------------- | :---------------------------------------------- | :--------------------------------------------------------- |
|  **1**  | **Menu Pass Purchase**       | `transaction.completed`      | `transaction-completed-menu-pass-01.json`       | Required                                                   |
|  **2**  | **Payment Failure**          | `transaction.payment_failed` | `transaction-payment-failed-01.json`            | Required                                                   |
| **3a**  | **Subscription Start (Txn)** | `transaction.completed`      | `transaction-completed-subscription-01.json`    | Required                                                   |
| **3b**  | **Subscription Start (Sub)** | `subscription.created`       | `subscription-created-01.json`                  | Required                                                   |
|  **4**  | **Subscription Renewal**     | `transaction.completed`      | `transaction-completed-renewal-01.json`         | Optional (skip unless a documented dashboard route exists) |
|  **5**  | **Plan Upgrade**             | `subscription.updated`       | `subscription-updated-upgrade-01.json`          | Required                                                   |
|  **6**  | **Cycle Change**             | `subscription.updated`       | `subscription-updated-cycle-change-01.json`     | Required                                                   |
|  **7**  | **Cancel at Period End**     | `subscription.updated`       | `subscription-cancel-scheduled-01.json`         | Required                                                   |
|  **8**  | **Resume Subscription**      | `subscription.updated`       | `subscription-resumed-01.json`                  | Required                                                   |
|  **9**  | **Renewal Past Due**         | `subscription.past_due`      | `subscription-past-due-01.json`                 | Optional (skip unless a documented dashboard route exists) |
| **10a** | **Refund Menu Pass**         | `adjustment.created`         | `adjustment-refund-menu-pass-01.json`           | Required                                                   |
| **10b** | **Refund Subscription**      | `adjustment.created`         | `adjustment-refund-subscription-01.json`        | Required                                                   |
| **11**  | **Dispute / Chargeback**     | `adjustment.created`         | `adjustment-chargeback-01.json`                 | Optional (skip unless a documented dashboard route exists) |
| **12**  | **Annual to Monthly Change** | `subscription.updated`       | `subscription-updated-cycle-to-monthly-01.json` | Optional (skip unless a documented dashboard route exists) |

---

## 7. Owner Checklist Per Scenario

Use this detailed checklist to track progress and verify what to click, copy, and paste for each scenario:

### Step 0 — Catalog Verification

- **Click:** In Paddle Sandbox, navigate to **Catalog** → **Prices** (or **Products**).
- **Doc:** [Paddle Docs — Product Catalog](https://developer.paddle.com/build/catalog/overview)
- **Copy:** Verify the 5 seeded price IDs match exactly:
  - Menu Pass ($4.99): `pri_01m6jmyx4dzt8jm95ddzf49ete`
  - Home Chef Monthly ($9.99): `pri_01m6jn1q648sj4h0r3shh82ywz`
  - Home Chef Annual ($99.00): `pri_01m6jn43je4f4tdzgxwcyrq6rd`
  - Pro Host Monthly ($19.99): `pri_01m6jn6rfrr23dv49zhf8nhvb0`
  - Pro Host Annual ($199.00): `pri_01m6jn84ajzmm2ags5vsrzve52`
- **Paste as:** N/A (Stop immediately if any price ID differs).

### Scenario 1 — Menu Pass Purchase

- **Click:** Copy payment link for Menu Pass (`pri_01m6jmyx4dzt8jm95ddzf49ete`) → Open checkout URL in incognito browser → Pay with test card `4242 4242 4242 4242`, any future MM/YY, any 3-digit CVC, any postal code.
- **Doc:** [Paddle Docs — Payment Links](https://developer.paddle.com/build/checkout/payment-links) and [Paddle Docs — Test Cards](https://developer.paddle.com/concepts/payment-methods/credit-debit-cards#test-cards)
- **Copy:** Event log payload for `transaction.completed`.
- **Paste as:** `transaction-completed-menu-pass-01.json`

### Scenario 2 — Payment Failure

- **Click:** Open checkout for Menu Pass ($4.99) → Pay with decline test card `4000 0000 0000 0002`, any future date, CVC `123`.
- **Doc:** [Paddle Docs — Test Cards](https://developer.paddle.com/concepts/payment-methods/credit-debit-cards#test-cards)
- **Copy:** Event log payload for `transaction.payment_failed`.
- **Paste as:** `transaction-payment-failed-01.json`

### Scenario 3a — Subscription Start (Transaction)

- **Click:** Open checkout for Home Chef Monthly ($9.99, `pri_01m6jn1q648sj4h0r3shh82ywz`) → Pay with test card `4242 4242 4242 4242` → Creates Subscription A.
- **Doc:** [Paddle Docs — Subscriptions Overview](https://developer.paddle.com/build/subscriptions/overview) and [Paddle Docs — Test Cards](https://developer.paddle.com/concepts/payment-methods/credit-debit-cards#test-cards)
- **Copy:** Event log payload for `transaction.completed`.
- **Paste as:** `transaction-completed-subscription-01.json`

### Scenario 3b — Subscription Start (Subscription)

- **Click:** Same checkout as Scenario 3a (captured alongside 3a upon subscription creation).
- **Doc:** [Paddle Docs — Subscriptions Overview](https://developer.paddle.com/build/subscriptions/overview)
- **Copy:** Event log payload for `subscription.created`.
- **Paste as:** `subscription-created-01.json`

### Scenario 4 — Subscription Renewal (OPTIONAL)

- **Click:** Skip unless a documented dashboard route exists.
- **Doc:** [Paddle Docs — Subscription Lifecycle](https://developer.paddle.com/build/subscriptions/subscription-lifecycle)
- **Copy:** Event log payload for `transaction.completed` (renewal).
- **Paste as:** `transaction-completed-renewal-01.json`

### Scenario 5 — Plan Upgrade

- **Click:** Go to Subscriptions → select Subscription A → click Change price / Edit items → select Pro Host Monthly ($19.99, `pri_01m6jn6rfrr23dv49zhf8nhvb0`) with immediate proration.
- **Doc:** [Paddle Docs — Update Subscriptions](https://developer.paddle.com/build/subscriptions/update-subscriptions)
- **Copy:** Event log payload for `subscription.updated`.
- **Paste as:** `subscription-updated-upgrade-01.json`

### Scenario 6 — Cycle Change

- **Click:** Go to Subscriptions → select Subscription A → click Change price → select Pro Host Annual ($199.00, `pri_01m6jn84ajzmm2ags5vsrzve52`) scheduled at next billing period or immediate.
- **Doc:** [Paddle Docs — Update Subscriptions](https://developer.paddle.com/build/subscriptions/update-subscriptions)
- **Copy:** Event payload for `subscription.updated`.
- **Paste as:** `subscription-updated-cycle-change-01.json`

### Scenario 7 — Cancel at Period End

- **Click:** Go to Subscriptions → select Subscription A → click Cancel subscription → choose "At the end of the billing period" (`scheduled_change.action = "cancel"`).
- **Doc:** [Paddle Docs — Cancel Subscriptions](https://developer.paddle.com/build/subscriptions/cancel-subscriptions)
- **Copy:** Event log payload for `subscription.updated` (`scheduled_change.action = "cancel"`).
- **Paste as:** `subscription-cancel-scheduled-01.json`

### Scenario 8 — Resume Subscription

- **Click:** Go to Subscriptions → select Subscription A → click Resume subscription / Undo cancellation (clearing `scheduled_change`).
- **Doc:** [Paddle Docs — Pause & Resume](https://developer.paddle.com/build/subscriptions/pause-resume-subscriptions)
- **Copy:** Event log payload for `subscription.updated` (`scheduled_change = null`).
- **Paste as:** `subscription-resumed-01.json`

### Scenario 9 — Renewal Past Due (OPTIONAL)

- **Click:** Skip unless a documented dashboard route exists (test card `4000 0027 6000 3184` declines renewals, but triggering renewal requires advancing billing date via API).
- **Doc:** [Paddle Docs — Test Cards](https://developer.paddle.com/concepts/payment-methods/credit-debit-cards#test-cards)
- **Copy:** Event log payload for `subscription.past_due`.
- **Paste as:** `subscription-past-due-01.json`

### Scenario 10a — Refund Menu Pass

- **Click:** Go to Transactions → select Menu Pass transaction from Scenario 1 → click Issue refund → select full refund.
- **Doc:** [Paddle Docs — Issue Refund](https://developer.paddle.com/build/transactions/issue-refund)
- **Copy:** Event log payload for `adjustment.created` (`action = "refund"`).
- **Paste as:** `adjustment-refund-menu-pass-01.json`

### Scenario 10b — Refund Subscription

- **Click:** Go to Transactions → select Subscription initial transaction from Scenario 3a → click Issue refund → select full refund.
- **Doc:** [Paddle Docs — Issue Refund](https://developer.paddle.com/build/transactions/issue-refund)
- **Copy:** Event payload for `adjustment.created` (`action = "refund"`).
- **Paste as:** `adjustment-refund-subscription-01.json`

### Scenario 11 — Dispute / Chargeback (OPTIONAL)

- **Click:** Skip unless a documented dashboard route exists (no dashboard or API chargeback simulation exists in Paddle sandbox documentation).
- **Doc:** [Paddle Docs — Adjustments Overview](https://developer.paddle.com/build/transactions/adjustments-overview)
- **Copy:** Event payload for `adjustment.created` (`action = "chargeback"`).
- **Paste as:** `adjustment-chargeback-01.json`

### Scenario 12 — Annual to Monthly Change (OPTIONAL)

- **Click:** Skip unless a documented dashboard route exists (go to Subscriptions → select an annual subscription → change price to monthly scheduled at renewal).
- **Doc:** [Paddle Docs — Update Subscriptions](https://developer.paddle.com/build/subscriptions/update-subscriptions)
- **Copy:** Event payload for `subscription.updated`.
- **Paste as:** `subscription-updated-cycle-to-monthly-01.json`

---

## 8. Scrubbing Rules & Repository Storage

1. **Owner Action:**
   - Owner uses a disposable throwaway email (e.g. `test-capture-01@example.test`) during test checkout.
   - Owner copies raw JSON from Paddle Sandbox **Event log** and pastes it to Antigravity.
2. **Antigravity Scrubbing Procedure:**
   - **PII Removed:** Real customer email addresses, personal names, street addresses, postal codes, and IP addresses are replaced with standard synthetic placeholders (`buyer-01@example.test`, `"Test Buyer"`, `"100 Test St"`, `"192.0.2.1"`).
   - **IDs Preserved:** Real Paddle prefixes and structural object IDs (`pri_...`, `pro_...`, `txn_...`, `sub_...`, `ctm_...`, `adj_...`) and JSON data types are preserved intact.
   - **Signature Verification:** The fixture files store the scrubbed JSON body. In test suites, signature verification tests generate a fresh `Paddle-Signature` header dynamically using the unit test secret (`pdl_ntfset_test_secret`) and the Web Crypto verifier.
3. **Repository Directory Structure:**
   - Scrubbed JSON files are saved to: `docs/contracts/fixtures/paddle/<fixture-name>.json`
   - A companion index is maintained at `docs/contracts/fixtures/paddle/README.md` with the following structure:
     ```markdown
     | Fixture Name                            | Scenario | Event Type            | Paddle Event ID | Scrub Notes                 |
     | :-------------------------------------- | :------: | :-------------------- | :-------------- | :-------------------------- |
     | transaction-completed-menu-pass-01.json |    1     | transaction.completed | evt_...         | Sanitized test email and IP |
     ```
