# P0-WP05 — Owner's Step-by-Step Paddle Sandbox Fixture Capture Guide

- **Plan:** `docs/plans/payment-architecture.md` (section 7, Phase 0)
- **Work Package Reference:** `docs/work-packages/payment-architecture/p0-wp05-paddle-fixtures.md`
- **Audience:** Product Owner
- **Execution Principle:** **Zero Lovable Actions.** The already-deployed Spike A function (`payment-webhook`) handles HTTP delivery automatically. The owner copies raw JSON payloads directly from Paddle's sandbox dashboard. No secret configuration or capture build in Lovable is needed.

---

## 1. Overview & Objective

To build the Paddle adapter and contract tests with exact fidelity, we capture real JSON webhook payloads from the Paddle Billing Sandbox.

- **Required Fixture Count:** 12 required fixture files resulting from required lifecycle scenarios (Scenarios 1, 2, 3a, 3b, 3c, 5, 6, 7, 8, 10a, 10b, and 13); the gate requirement stays "at least 10" scrubbed fixtures, and updated-adjustment files are bonus.
- **Target Fixture Directory:** `docs/contracts/fixtures/paddle/`
- **Failure Recovery:** If any scenario fails or an event payload cannot be captured, the owner notes the gap in the work package notes, re-attempts the scenario with a fresh test transaction or subscription, and does not proceed to P2-WP03 deployment until all required fixtures are committed and verified.
- **Strict Security Guardrail:** **Never paste `pdl_ntfset_` (notification webhook secret) or `pdl_sdbx_apikey_` (sandbox API key) values into any agent, document, or chat.**

> [!NOTE]
> **Notes for adapter authors:** See [Adapter mapping rules in docs/contracts/payment-adapter.md](../../contracts/payment-adapter.md#adapter-mapping-rules-provisional-until-the-p1-wp06-freeze) for normalization invariants governing all fixtures.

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
       received: true,
       provider,
       bodySha256,
       receivedAt: new Date().toISOString(),
     }),
     { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
   );
   ```

No new edge function deployment, environment secret update, or Lovable branch build is needed for this spike.

---

## 3. Prerequisites & One-Time Setup

1. **Browser Window 1:** Sign in to Paddle Sandbox Dashboard at `https://sandbox-vendors.paddle.com`.
2. **Browser Window 2:** Open a text editor (e.g., VS Code or Notes) to temporarily stage copied JSON payloads.
3. **Verify Catalog Prices in Paddle Sandbox Dashboard:**
   Before initiating transactions, confirm the 5 catalog prices exist under **Catalog** → **Prices** (seeded via Migration 0039 / Seed 01):
   - **Menu Pass ($4.99):** `pri_01m6jmyx4dzt8jm95ddzf49ete`
   - **Home Chef Monthly ($9.99):** `pri_01m6jn1q648sj4h0r3shh82ywz`
   - **Home Chef Annual ($99.00):** `pri_01m6jn43je4f4tdzgxwcyrq6rd`
   - **Pro Host Monthly ($19.99):** `pri_01m6jn6rfrr23dv49zhf8nhvb0`
   - **Pro Host Annual ($199.00):** `pri_01m6jn84ajzmm2ags5vsrzve52`
     _(If any ID differs, STOP and report the mismatch to Antigravity before running scenarios)._

### 3.1 Prerequisite: Default Payment Link and Paddle.js Test Page

In the Paddle Billing Sandbox, opening a transaction checkout directly requires setting a **Default payment link** pointing to a URL where `Paddle.js` is loaded.

> [!NOTE]
> **No Domain Approval Required in Sandbox:** Paddle sandbox environments do not require domain approval or website verification. The Default payment link is configured directly as `http://localhost:8000/checkout.html` in the dashboard under **Checkout** → **Checkout settings** → **Default payment link**.

#### Route Comparison for Non-Developer Owner

We evaluated three options to provide the required sandbox checkout surface with zero Lovable actions and minimal effort:

| Option                                  | Architecture                                                                                                                                                                                                                                       | Owner Effort                                                                                                   | Risk & Exposure                                                                                                                                                        | Recommended       |
| :-------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| **Option 1: Local Static Test Page**    | Download ready-made [`paddle-sandbox-checkout.html`](tools/paddle-sandbox-checkout.html) from the repository, insert sandbox client token locally, and serve via built-in Python server bound to `127.0.0.1:8000` from an isolated folder.         | **~10 minutes** (download pre-built file, insert token, run 1 terminal command). Zero coding or file creation. | **Lowest risk** when isolated in a dedicated empty folder and bound strictly to localhost (127.0.0.1). Zero external hosting infrastructure, zero production exposure. | **(Recommended)** |
| **Option 2: Drag-and-Drop Static Host** | Upload `paddle-sandbox-checkout.html` to a free drag-and-drop static host such as [Tiiny Host](https://tiiny.host/) without Git or CLI setup. Set Default payment link to the generated URL (e.g. `https://<subdomain>.tiiny.site/checkout.html`). | **~10 minutes** (drag file onto browser, copy generated link, paste into Paddle).                              | Low risk, but relies on an external 3rd-party hosting service and creates a publicly accessible URL.                                                                   | No                |
| **Option 3: Staging/Lovable App Route** | Add a temporary `/test-paddle-checkout` route to the existing React/Vite app and deploy via Lovable/staging.                                                                                                                                       | **High effort** (requires code modification, commit, build, and preview deploy).                               | **High risk.** Contaminates production codebase with pre-Phase 2 test harness code; violates Zero Lovable Actions rule.                                                | No                |

**Why Option 1 is Preferred:**
Option 1 executes completely on `http://localhost:8000` bound strictly to `127.0.0.1`, keeping the test page private and local without relying on any external 3rd-party hosting provider or exposing files to the local network.

#### Recommended Implementation (Option 1): Step-by-Step

_Reference: [Paddle Docs — Sandbox Overview](https://developer.paddle.com/sdks/sandbox/) and [Paddle Docs — Include Paddle.js](https://developer.paddle.com/paddle-js/about/include-paddlejs/)_

1. **Get Sandbox Client Token:**
   - In Paddle Sandbox Dashboard, navigate to **Developer tools** → **Authentication** (under Client-side tokens).
   - Generate or copy your sandbox client token (starts with `test_`).
   - _Security Note:_ The client-side token (`test_...`) is designed for browser use per Paddle documentation. It goes **only** into your local `checkout.html` file on your machine and is **never** pasted into chat, issues, or GitHub.

2. **Configure Default Payment Link in Paddle Dashboard:**
   - Navigate to **Checkout** → **Checkout settings**.
   - Under **Default payment link**, enter: `http://localhost:8000/checkout.html`
   - Click **Save**. (No domain verification or website approval is required in sandbox).

3. **Download and Prepare Ready-Made Helper File in an Isolated Folder:**
   - Create a new empty folder on your machine (e.g. `paddle-capture` on your Desktop).
   - In GitHub, navigate to [`docs/work-packages/payment-architecture/tools/paddle-sandbox-checkout.html`](tools/paddle-sandbox-checkout.html).
   - Click **Raw**, then right-click and choose **Save As...** (or press Ctrl+S / Cmd+S) to save it directly into that new empty folder (`paddle-capture`) as `checkout.html`.
   - **Editing Instructions:**
     - **On Mac:** Open `checkout.html` with TextEdit. You **must** switch it to plain text first (**Format** → **Make Plain Text**, or `Cmd + Shift + T`) before saving, so TextEdit does not save rich text.
     - **On Windows:** Open `checkout.html` with Notepad.
     - Verify the saved file name is exactly `checkout.html` (make sure it did not become `checkout.html.txt`).
     - Replace `test_YOUR_CLIENT_TOKEN_HERE` with your actual sandbox client token from Step 1, and save the file.

4. **Start the Local Web Server Bound Strictly to Localhost:**
   - **On Mac:**
     - Open Terminal (`Cmd + Space`, type `Terminal`, press Enter).
     - Navigate to the isolated empty folder:
       ```bash
       cd ~/Desktop/paddle-capture
       ```
     - Run the server bound to `127.0.0.1` (so it is not exposed to the local network):
       ```bash
       python3 -m http.server 8000 --bind 127.0.0.1
       ```
   - **On Windows:**
     - Open the isolated empty folder (`paddle-capture` on Desktop) in File Explorer.
     - Hold `Shift` and right-click in an empty space, then select **Open PowerShell window here** (or **Open in Terminal**).
     - Run the server bound to `127.0.0.1`:
       ```powershell
       py -m http.server 8000 --bind 127.0.0.1
       ```
       _(or `python -m http.server 8000 --bind 127.0.0.1`)_
   - **What You See When It Works:**
     The terminal will print:
     ```text
     Serving HTTP on 127.0.0.1 port 8000 (http://127.0.0.1:8000/) ...
     ```
   - **How to Stop It:**
     When you finish capturing fixtures, press `Ctrl + C` in the Terminal/PowerShell window to shut down the server.
   - **What to Do If Python Is Missing or System Prompts Install:**
     If a system popup asks to install developer tools (e.g. `xcode-select` prompt on Mac) or the Microsoft Store opens (on Windows), or Terminal/PowerShell reports `python3: command not found` / `py: command not found`:
     Click **Cancel** or **Close** the window immediately. Do **NOT** install developer tools or Microsoft Store packages. Stop and report to Antigravity; **Option 2 (drag-and-drop hosting)** is the immediate fallback.

---

## 4. Test Card & Payment Information

Use these standard Paddle sandbox test payment details across all checkout flows:

- **Card Number (Successful Payment):** `4242 4242 4242 4242`
- **Card Number (Payment Failure / Decline):** `4000 0000 0000 0002`
- **Expiry Date:** Any future month/year (e.g., `12/28`)
- **CVV / CVC:** Any 3 digits (e.g., `123`)
- **Customer Email:** Any disposable synthetic address (e.g., `test-capture-01@example.test`)
- **Customer Name:** `Test Buyer`
- **Billing Country / ZIP:** United States (`US`), Postal Code `10001`

---

## 5. Execution Paths in Paddle Sandbox

### Primary Execution Path: Transaction Link (via Sandbox Dashboard & Runner)

_Reference: [Paddle Docs — Create transaction](https://developer.paddle.com/build/transactions/create-transaction)_

1. In the left navigation menu, click **Transactions**.
2. Click **Create transaction** (top-right button).
3. Under **Customer details**, enter a disposable throwaway email (e.g., `test-capture-01@example.test`).
4. Under **Items**, click **Add price** and choose the pre-existing price (e.g., Menu Pass `pri_01m6jmyx4dzt8jm95ddzf49ete`).
5. Click **Save** or **Create transaction**.
6. On the transaction summary screen:
   - Copy the transaction ID (`txn_...`) and paste into your local `checkout.html` runner to open the checkout overlay; OR
   - Click **Checkout link** (or **Copy checkout URL**) (UNVERIFIED: depends on dashboard version; use the runner above as the verified route) to open the checkout page directly.
7. Complete checkout using the test payment details from Section 4.

---

## 6. Step-by-Step Execution Guide

### Step A: Check Event Log or Configure Notification Destination (Conditional)

_Reference: [Paddle Docs — Webhook Simulator](https://developer.paddle.com/webhooks/test-webhooks#event-log)_

> [!NOTE]
> **Dashboard Location:** Look for **Events** in the left menu (or **Events** → **Event log** / **Simulations**).
>
> **Conditional Check:** After Scenario 1, open Events in the left menu. If the transaction events are listed with copyable JSON, continue without a destination. If not, do the destination fallback below, then repeat Scenario 1.
>
> 1. In Paddle Sandbox, navigate to **Events** in the left menu.
> 2. If recent test events appear and allow clicking to view the event and copy raw JSON, you can capture all payloads directly from the Event log without configuring a destination.
> 3. If the Event log is empty or Paddle requires an active destination to record event bodies in your sandbox, configure a destination as follows:
>    - Navigate to **Notifications** (under **Developer tools**) → **New destination**.
>    - Set **URL** to: `https://yityvtolpcpbmxqnddan.supabase.co/functions/v1/payment-webhook/paddle`
>    - Set **Notification type** to **Webhook**, select **All events**, and save. The deployed Spike A endpoint will acknowledge deliveries with `200 OK`.

---

### Step B: Execute the Scenarios and Copy Payloads

Follow these scenarios in sequence. For each scenario:

1. Perform the documented action.
2. Navigate to **Events** in the left menu (or **Events** → **Event log**).
3. Find the emitted event, click **Copy JSON**, and paste the full JSON object to Antigravity.

|    #    | Scenario                     | Expected event(s)                                             | Fixture file(s)                                                                                 | Required/Optional                                          |
| :-----: | :--------------------------- | :------------------------------------------------------------ | :---------------------------------------------------------------------------------------------- | :--------------------------------------------------------- |
| **0.5** | **Runner Smoke Test**        | None (verification only)                                      | N/A (Smoke test overlay, cancel without paying)                                                 | Required before Scenario 1                                 |
|  **1**  | **Menu Pass Purchase**       | `transaction.completed`                                       | `transaction-completed-menu-pass-01.json`                                                       | Required                                                   |
|  **2**  | **Payment Failure**          | `transaction.payment_failed`                                  | `transaction-payment-failed-01.json`                                                            | Required                                                   |
| **3a**  | **Subscription Start (Txn)** | `transaction.completed`                                       | `transaction-completed-subscription-01.json`                                                    | Required                                                   |
| **3b**  | **Subscription Start (Sub)** | `subscription.created`                                        | `subscription-created-01.json`                                                                  | Required                                                   |
| **3c**  | **Subscription Activated**   | `subscription.activated`                                      | `subscription-activated-01.json`                                                                | Required                                                   |
|  **4**  | **Subscription Renewal**     | `subscription.updated`                                        | `subscription-updated-renewal-01.json`                                                          | Optional (skip unless a documented dashboard route exists) |
|  **5**  | **Plan Upgrade**             | `subscription.updated`                                        | `subscription-updated-upgrade-01.json`                                                          | Required                                                   |
|  **6**  | **Cycle Change**             | `subscription.updated`                                        | `subscription-updated-cycle-change-01.json`                                                     | Required                                                   |
|  **7**  | **Cancel at Period End**     | `subscription.updated`                                        | `subscription-cancel-scheduled-01.json`                                                         | Required                                                   |
|  **8**  | **Resume Subscription**      | `subscription.updated`                                        | `subscription-resumed-01.json`                                                                  | Required                                                   |
|  **9**  | **Renewal Past Due**         | `subscription.past_due`                                       | `subscription-past-due-01.json`                                                                 | Optional (skip unless a documented dashboard route exists) |
| **10a** | **Refund Menu Pass**         | `adjustment.created` (and `adjustment.updated` if approved)   | `adjustment-refund-menu-pass-01.json` (and `adjustment-refund-menu-pass-updated-01.json`)       | Required (updated is bonus)                                |
| **10b** | **Refund Subscription**      | `adjustment.created` (and `adjustment.updated` if approved)   | `adjustment-refund-subscription-01.json` (and `adjustment-refund-subscription-updated-01.json`) | Required (updated is bonus)                                |
| **11**  | **Dispute / Chargeback**     | `adjustment.created`                                          | `adjustment-chargeback-01.json`                                                                 | Optional (skip unless a documented dashboard route exists) |
| **12**  | **Annual to Monthly Change** | `subscription.updated`                                        | `subscription-updated-cycle-to-monthly-01.json`                                                 | Optional (skip unless a documented dashboard route exists) |
| **13**  | **Immediate Cancellation**   | `subscription.canceled` (and `subscription.updated` if shown) | `subscription-canceled-01.json`                                                                 | Required                                                   |

---

## 7. Owner Checklist Per Scenario

Use this detailed checklist to track progress and verify what to click, copy, and paste for each scenario:

### Step 0 — Catalog Verification

- **Click:** In Paddle Sandbox, navigate to **Catalog** → **Prices** (or **Products**).
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/)
- **Copy:** Verify the 5 seeded price IDs match exactly:
  - Menu Pass ($4.99): `pri_01m6jmyx4dzt8jm95ddzf49ete`
  - Home Chef Monthly ($9.99): `pri_01m6jn1q648sj4h0r3shh82ywz`
  - Home Chef Annual ($99.00): `pri_01m6jn43je4f4tdzgxwcyrq6rd`
  - Pro Host Monthly ($19.99): `pri_01m6jn6rfrr23dv49zhf8nhvb0`
  - Pro Host Annual ($199.00): `pri_01m6jn84ajzmm2ags5vsrzve52`
- **Paste as:** N/A (Stop immediately if any price ID differs).

### Step 0.5 — Runner Smoke Test (Verify Checkout Overlay Before Capturing)

- **Click:** In Paddle Sandbox, navigate to **Transactions** → **Create transaction** → Select Menu Pass (`pri_01m6jmyx4dzt8jm95ddzf49ete`) → Enter disposable email (`smoke-test@example.test`) → Click **Save** → Copy `txn_...` ID → Open `http://localhost:8000/checkout.html` in browser → Paste `txn_...` ID → Click **Open Checkout**.
- **Doc:** [Paddle Docs — Create transaction](https://developer.paddle.com/build/transactions/create-transaction) and [Paddle Docs — Include Paddle.js](https://developer.paddle.com/paddle-js/about/include-paddlejs/)
- **Verify:** See the Paddle overlay open displaying Menu Pass for **$4.99**. Close overlay without paying.
- **Paste as:** N/A (Smoke test verification).

### Scenario 1 — Menu Pass Purchase

- **Click:** Create a transaction for Menu Pass (`pri_01m6jmyx4dzt8jm95ddzf49ete`) → Open checkout overlay/link → Pay with test card `4242 4242 4242 4242`, any future MM/YY, any 3-digit CVC, postal code `10001`.
- **Doc:** [Paddle Docs — Create transaction](https://developer.paddle.com/build/transactions/create-transaction) and [Paddle Docs — Test Cards](https://developer.paddle.com/concepts/payment-methods/card/)
- **Copy:** Event log payload for `transaction.completed`.
- **Paste as:** `transaction-completed-menu-pass-01.json`

### Scenario 2 — Payment Failure

- **Click:** Open checkout for Menu Pass ($4.99) → Pay with decline test card `4000 0000 0000 0002`, any future date, CVC `123`.
- **Doc:** [Paddle Docs — Test Cards](https://developer.paddle.com/concepts/payment-methods/card/)
- **Copy:** Event log payload for `transaction.payment_failed`.
- **Paste as:** `transaction-payment-failed-01.json`

### Scenario 3a — Subscription Start (Transaction)

- **Click:** Create a transaction for Home Chef Monthly ($9.99, `pri_01m6jn1q648sj4h0r3shh82ywz`) → Pay with test card `4242 4242 4242 4242` → Creates Subscription A.
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/) and [Paddle Docs — Test Cards](https://developer.paddle.com/concepts/payment-methods/card/)
- **Copy:** Event log payload for `transaction.completed`.
- **Paste as:** `transaction-completed-subscription-01.json`

### Scenario 3b — Subscription Start (Subscription)

- **Click:** Same checkout as Scenario 3a (captured alongside 3a upon subscription creation).
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/)
- **Copy:** Event log payload for `subscription.created`.
- **Paste as:** `subscription-created-01.json`

### Scenario 3c — Subscription Activated

- **Click:** Same checkout as Scenario 3a (captured alongside 3a and 3b upon subscription activation).
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/)
- **Copy:** Event log payload for `subscription.activated`.
- **Paste as:** `subscription-activated-01.json`

### Scenario 4 — Subscription Renewal (OPTIONAL)

- **Click:** Skip unless a documented dashboard route exists.
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/)
- **Copy:** Event log payload for `subscription.updated` (renewal).
- **Paste as:** `subscription-updated-renewal-01.json`

### Scenario 5 — Plan Upgrade

- **Click:** Go to Subscriptions → select Subscription A → click Change price / Edit items → select Pro Host Monthly ($19.99, `pri_01m6jn6rfrr23dv49zhf8nhvb0`) with immediate proration.
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/) and [Paddle Docs — Proration](https://developer.paddle.com/concepts/subscriptions/proration/)
- **Copy:** Event log payload for `subscription.updated`.
- **Paste as:** `subscription-updated-upgrade-01.json`

### Scenario 6 — Cycle Change

- **Click:** Go to Subscriptions → select Subscription A → click Change price → select Pro Host Annual ($199.00, `pri_01m6jn84ajzmm2ags5vsrzve52`) with immediate proration.
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/) and [Paddle Docs — Proration](https://developer.paddle.com/concepts/subscriptions/proration/)
- **Copy:** Event payload for `subscription.updated`.
- **Paste as:** `subscription-updated-cycle-change-01.json`

### Scenario 7 — Cancel at Period End

- **Click:** Go to Subscriptions → select Subscription A → click Cancel subscription → choose "At the end of the billing period" (`scheduled_change.action = "cancel"`).
- **Doc:** [Paddle Docs — Cancel Subscriptions](https://developer.paddle.com/build/subscriptions/cancel-subscriptions/)
- **Copy:** Event log payload for `subscription.updated` (`scheduled_change.action = "cancel"`).
- **Paste as:** `subscription-cancel-scheduled-01.json`

### Scenario 8 — Resume Subscription

- **Click:** Go to Subscriptions → select Subscription A → click Resume subscription / Undo cancellation (clearing `scheduled_change`).
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/)
- **Copy:** Event log payload for `subscription.updated` (`scheduled_change = null`).
- **Paste as:** `subscription-resumed-01.json`

### Scenario 9 — Renewal Past Due (OPTIONAL)

- **Click:** Skip unless a documented dashboard route exists (test card `4000 0027 6000 3184` declines renewals, but triggering renewal requires advancing billing date via API).
- **Doc:** [Paddle Docs — Test Cards](https://developer.paddle.com/concepts/payment-methods/card/)
- **Copy:** Event log payload for `subscription.past_due`.
- **Paste as:** `subscription-past-due-01.json`

### Scenario 10a — Refund Menu Pass

- **Click:** Go to Transactions → select Menu Pass transaction from Scenario 1 → click Issue refund → select full refund.
- **Doc:** [Paddle Docs — Issue Refund](https://developer.paddle.com/build/transactions/create-transaction-adjustments/) and [Paddle Docs — Adjustments API](https://developer.paddle.com/api-reference/adjustments/)
- **Important Note:** Paddle automatically processes and approves sandbox refund adjustments on a scheduled 10-minute cycle. After clicking Issue refund (which emits `adjustment.created`), wait up to 15 minutes, refresh the Events log, and copy the subsequent `adjustment.updated` payload (marking status `approved`). Do NOT attempt to refund the same transaction while a refund adjustment is pending approval, as Paddle will reject duplicate adjustments while one is pending.
- **Copy:** Every `adjustment.*` event that appears for the refund (copy `adjustment.created`, and `adjustment.updated` if the refund is approved afterwards).
- **Paste as:** `adjustment-refund-menu-pass-01.json` for created event; `adjustment-refund-menu-pass-updated-01.json` for updated event.

### Scenario 10b — Refund Subscription

- **Click:** Go to Transactions → select Subscription initial transaction from Scenario 3a → click Issue refund → select full refund.
- **Doc:** [Paddle Docs — Issue Refund](https://developer.paddle.com/build/transactions/create-transaction-adjustments/) and [Paddle Docs — Adjustments API](https://developer.paddle.com/api-reference/adjustments/)
- **Important Note:** Paddle automatically processes and approves sandbox refund adjustments on a scheduled 10-minute cycle. After clicking Issue refund (which emits `adjustment.created`), wait up to 15 minutes, refresh the Events log, and copy the subsequent `adjustment.updated` payload (marking status `approved`). Do NOT attempt to refund the same transaction while a refund adjustment is pending approval, as Paddle will reject duplicate adjustments while one is pending.
- **Copy:** Every `adjustment.*` event that appears for the refund (copy `adjustment.created`, and `adjustment.updated` if the refund is approved afterwards).
- **Paste as:** `adjustment-refund-subscription-01.json` for created event; `adjustment-refund-subscription-updated-01.json` for updated event.

### Scenario 11 — Dispute / Chargeback (OPTIONAL)

- **Click:** Skip unless a documented dashboard route exists (no dashboard or API chargeback simulation exists in Paddle sandbox documentation).
- **Doc:** [Paddle Docs — Adjustments API](https://developer.paddle.com/api-reference/adjustments/)
- **Copy:** Event payload for `adjustment.created` (`action = "chargeback"`).
- **Paste as:** `adjustment-chargeback-01.json`

### Scenario 12 — Annual to Monthly Change (OPTIONAL)

- **Click:** Skip unless a documented dashboard route exists (go to Subscriptions → select an annual subscription → change price to monthly scheduled at renewal).
- **Doc:** [Paddle Docs — Subscriptions API](https://developer.paddle.com/api-reference/subscriptions/)
- **Copy:** Event payload for `subscription.updated`.
- **Paste as:** `subscription-updated-cycle-to-monthly-01.json`

### Scenario 13 — Immediate Cancellation

- **Click:** Go to Subscriptions → select Subscription A → click Cancel subscription → choose immediate cancellation.
- **Doc:** [Paddle Docs — Cancel Subscriptions](https://developer.paddle.com/build/subscriptions/cancel-subscriptions/)
- **Copy:** Event log payload for `subscription.canceled` (and `subscription.updated` if shown).
- **Paste as:** `subscription-canceled-01.json`

---

## 8. Scrubbing Rules & Repository Storage

1. **Owner Action:**
   - Owner uses a disposable throwaway email (e.g. `test-capture-01@example.test`) during test checkout.
   - Owner copies raw JSON from Paddle Sandbox **Event log** and pastes it to Antigravity.
2. **Antigravity Scrubbing Procedure:**
   - **PII Removed:** Real customer email addresses, personal names, street addresses, postal codes, and IP addresses are replaced with standard synthetic placeholders (`buyer-01@example.test`, `"Test Buyer"`, `"100 Test St"`, `"192.0.2.1"`).
   - **Identifiers Normalized:** Real account prefixes (`ctm_`, `sub_`, `txn_`, `pri_`, `pro_`, `adj_`, `evt_`) are retained, while suffixes are replaced with deterministic 26-char lowercase alphanumeric test strings.
   - **Custom Data Preserved:** Internal routing UUIDs (`user_id`, `payment_id`) are replaced with standard synthetic test UUIDs.
   - **Signature Header:** The webhook payload is signed in test suites using the unit-test secret (`pdl_ntfset_test_secret`) and verified with the P0-WP04 signature verifier.
3. **Repository Path:** Scrubbed fixtures are stored under `docs/contracts/fixtures/paddle/<fixture-name>.json` with a corresponding `README.md` cataloging each fixture.
