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
> **Dashboard Location (UNVERIFIED):** Look for **Events** in the left menu; if the path differs, tell the owner to report the real menu labels to Antigravity. (Current Paddle documentation references the path as Paddle > Events > Simulations or Developer tools > Events).
>
> **Conditional Check:** Per Paddle documentation, events can be viewed without a webhook destination under Events in the left menu.
>
> 1. In Paddle Sandbox, navigate to **Events** in the left menu (or **Events** → **Simulations** / **Event log**).
> 2. If recent test events appear and allow clicking to view the event and copy raw JSON, you can capture all payloads directly from the Event log without configuring a destination.
> 3. If the Event log is empty or Paddle requires an active destination to record event bodies in your sandbox, configure a destination as follows:
>    - Navigate to **Notifications** (under **Events** or **Developer tools**) → **New destination**.
>    - Set **URL** to: `https://<project-ref>.supabase.co/functions/v1/payment-webhook/paddle`
>    - Set **Notification type** to **Webhook**, select **All events**, and save. The deployed Spike A endpoint will acknowledge deliveries with `200 OK`.

---

### Step B: Execute the Scenarios and Copy Payloads

Follow these scenarios in sequence. For each scenario:

1. Perform the documented action.
2. Navigate to **Events** in the left menu (or **Events** → **Event log**).
3. Find the emitted event, click **Copy JSON**, and paste the full JSON object to Antigravity.

|    #    | Scenario                                  | Subscription Scope                           | Action, Click Path & Documentation Reference                                                                                                                                                                                                                                                             | Expected Event               | Target Fixture Name                             |
| :-----: | :---------------------------------------- | :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------- | :---------------------------------------------- |
|  **1**  | **Menu Pass Purchase**                    | None (one-off)                               | Open checkout for Menu Pass ($4.99, `pri_01m6jmyx4dzt8jm95ddzf49ete`). Pay with test card `4242 4242 4242 4242`.<br/>_Doc: [Paddle Payment Links](https://developer.paddle.com/build/checkout/payment-links)_                                                                                            | `transaction.completed`      | `transaction-completed-menu-pass-01.json`       |
|  **2**  | **Payment Failure**                       | None (one-off)                               | Open checkout for Menu Pass ($4.99). Pay with decline test card `4000 0000 0000 0002`.<br/>_Doc: [Paddle Test Cards](https://developer.paddle.com/concepts/payment-methods/credit-debit-cards#test-cards)_                                                                                               | `transaction.payment_failed` | `transaction-payment-failed-01.json`            |
| **3a**  | **Subscription Start (Txn)**              | Creates **Subscription A**                   | Open checkout for Home Chef Monthly ($9.99, `pri_01m6jn1q648sj4h0r3shh82ywz`). Pay with test card `4242 4242 4242 4242`.<br/>_Doc: [Paddle Subscriptions](https://developer.paddle.com/build/subscriptions/overview)_                                                                                    | `transaction.completed`      | `transaction-completed-subscription-01.json`    |
| **3b**  | **Subscription Start (Sub)**              | Creates **Subscription A**                   | Captured alongside 3a above upon initial subscription creation.<br/>_Doc: [Paddle Subscriptions](https://developer.paddle.com/build/subscriptions/overview)_                                                                                                                                             | `subscription.created`       | `subscription-created-01.json`                  |
|  **4**  | **Subscription Renewal** _(OPTIONAL)_     | Subscription A                               | **UNVERIFIED in dashboard documentation.** Paddle docs describe advancing renewal dates via API (`next_billed_at`), not dashboard buttons.<br/>_API: `PATCH /subscriptions/{id}` with `next_billed_at`._ Skip if unavailable.                                                                            | `subscription.updated`       | `subscription-updated-renewal-01.json`          |
|  **5**  | **Plan Upgrade**                          | Acts on **Subscription A**                   | Go to **Subscriptions** → select Subscription A → click **Change price** / **Edit items** → select Pro Host Monthly ($19.99, `pri_01m6jn6rfrr23dv49zhf8nhvb0`) with immediate proration.<br/>_Doc: [Paddle Update Subscriptions](https://developer.paddle.com/build/subscriptions/update-subscriptions)_ | `subscription.updated`       | `subscription-updated-upgrade-01.json`          |
|  **6**  | **Billing Cycle Change**                  | Acts on **Subscription A** (now Pro Host)    | Go to **Subscriptions** → select Subscription A → click **Change price** → select Pro Host Annual ($199.00, `pri_01m6jn84ajzmm2ags5vsrzve52`).<br/>_Doc: [Paddle Update Subscriptions](https://developer.paddle.com/build/subscriptions/update-subscriptions)_                                           | `subscription.updated`       | `subscription-updated-cycle-change-01.json`     |
|  **7**  | **Cancel at Period End**                  | Acts on **Subscription A** (Pro Host Annual) | Go to **Subscriptions** → select Subscription A → click **Cancel subscription** → choose **At the end of the billing period** (`scheduled_change.action = "cancel"`).<br/>_Doc: [Paddle Cancel Subscriptions](https://developer.paddle.com/build/subscriptions/cancel-subscriptions)_                    | `subscription.updated`       | `subscription-cancel-scheduled-01.json`         |
|  **8**  | **Resume Subscription**                   | Acts on **Subscription A**                   | Go to **Subscriptions** → select Subscription A → click **Resume subscription** / **Undo cancellation** (clearing `scheduled_change`).<br/>_Doc: [Paddle Pause & Resume](https://developer.paddle.com/build/subscriptions/pause-resume-subscriptions)_                                                   | `subscription.updated`       | `subscription-resumed-01.json`                  |
|  **9**  | **Renewal Past Due** _(OPTIONAL)_         | Subscription A                               | **UNVERIFIED in dashboard documentation.** Card `4000 0027 6000 3184` declines renewals, but triggering renewal requires advancing billing date via API. Skip if no dashboard action exists.                                                                                                             | `subscription.past_due`      | `subscription-past-due-01.json`                 |
| **10a** | **Refund Menu Pass**                      | Scenario 1 Transaction                       | Go to **Transactions** → select Menu Pass transaction from Scenario 1 → click **Issue refund** → select full refund.<br/>_Doc: [Paddle Issue Refund](https://developer.paddle.com/build/transactions/issue-refund)_                                                                                      | `adjustment.created`         | `adjustment-refund-menu-pass-01.json`           |
| **10b** | **Refund Subscription**                   | Scenario 3 Transaction                       | Go to **Transactions** → select Subscription initial transaction from Scenario 3 → click **Issue refund** → select full refund.<br/>_Doc: [Paddle Issue Refund](https://developer.paddle.com/build/transactions/issue-refund)_                                                                           | `adjustment.created`         | `adjustment-refund-subscription-01.json`        |
| **11**  | **Dispute / Chargeback** _(OPTIONAL)_     | Any Transaction                              | **UNVERIFIED in dashboard documentation.** No dashboard or API chargeback simulation exists in Paddle sandbox documentation. Skip if unavailable.                                                                                                                                                        | `adjustment.created`         | `adjustment-chargeback-01.json`                 |
| **12**  | **Annual to Monthly Change** _(OPTIONAL)_ | Annual Subscription                          | Go to **Subscriptions** → select an annual subscription → change price to monthly scheduled at renewal.                                                                                                                                                                                                  | `subscription.updated`       | `subscription-updated-cycle-to-monthly-01.json` |

---

## 7. Owner Checklist Per Scenario

Use this quick checklist to track progress and verify what to click, copy, and paste for each required scenario:

- [ ] **Step 0 — Catalog Verification**
  - Verify 5 seeded IDs in Paddle Catalog: Menu Pass (`pri_01m6jmyx4dzt8jm95ddzf49ete`), Home Chef Mo (`pri_01m6jn1q648sj4h0r3shh82ywz`), Home Chef Yr (`pri_01m6jn43je4f4tdzgxwcyrq6rd`), Pro Host Mo (`pri_01m6jn6rfrr23dv49zhf8nhvb0`), Pro Host Yr (`pri_01m6jn84ajzmm2ags5vsrzve52`).
  - Stop if any ID differs.

- [ ] **Scenario 1 — Menu Pass Purchase ($4.99)**
  - **Click:** Copy payment link for Menu Pass (`pri_01m6jmyx4dzt8jm95ddzf49ete`) → Open checkout → Pay with `4242 4242 4242 4242`.
  - **Copy:** Event log payload for `transaction.completed`.
  - **Paste to Antigravity:** Target fixture `transaction-completed-menu-pass-01.json`.

- [ ] **Scenario 2 — Payment Failure ($4.99)**
  - **Click:** Open checkout for Menu Pass → Pay with decline card `4000 0000 0000 0002`.
  - **Copy:** Event log payload for `transaction.payment_failed`.
  - **Paste to Antigravity:** Target fixture `transaction-payment-failed-01.json`.

- [ ] **Scenario 3 — Subscription Start (Home Chef Monthly $9.99)**
  - **Click:** Open checkout for Home Chef Monthly (`pri_01m6jn1q648sj4h0r3shh82ywz`) → Pay with `4242 4242 4242 4242`.
  - **Copy:** Event log payloads for both `transaction.completed` and `subscription.created`.
  - **Paste to Antigravity:** Target fixtures `transaction-completed-subscription-01.json` and `subscription-created-01.json`.

- [ ] **Scenario 5 — Plan Upgrade (Pro Host Monthly $19.99)**
  - **Click:** Go to Subscriptions → select Subscription A → Edit price to Pro Host Monthly (`pri_01m6jn6rfrr23dv49zhf8nhvb0`) with immediate proration.
  - **Copy:** Event log payload for `subscription.updated`.
  - **Paste to Antigravity:** Target fixture `subscription-updated-upgrade-01.json`.

- [ ] **Scenario 6 — Cycle Change (Pro Host Annual $199.00)**
  - **Click:** Go to Subscriptions → select Subscription A → Edit price to Pro Host Annual (`pri_01m6jn84ajzmm2ags5vsrzve52`).
  - **Copy:** Event log payload for `subscription.updated`.
  - **Paste to Antigravity:** Target fixture `subscription-updated-cycle-change-01.json`.

- [ ] **Scenario 7 — Cancel at Period End**
  - **Click:** Go to Subscriptions → select Subscription A → Cancel subscription at end of billing period.
  - **Copy:** Event log payload for `subscription.updated` (`scheduled_change.action = "cancel"`).
  - **Paste to Antigravity:** Target fixture `subscription-cancel-scheduled-01.json`.

- [ ] **Scenario 8 — Resume Subscription**
  - **Click:** Go to Subscriptions → select Subscription A → Resume subscription / undo cancellation.
  - **Copy:** Event log payload for `subscription.updated` (`scheduled_change = null`).
  - **Paste to Antigravity:** Target fixture `subscription-resumed-01.json`.

- [ ] **Scenario 10 — Refund (Menu Pass and Subscription)**
  - **Click:** Go to Transactions → select Menu Pass transaction → Issue refund. Then select Subscription transaction → Issue refund.
  - **Copy:** Event log payloads for `adjustment.created` / `adjustment.updated` (`action = "refund"`).
  - **Paste to Antigravity:** Target fixtures `adjustment-refund-menu-pass-01.json` and `adjustment-refund-subscription-01.json`.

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
