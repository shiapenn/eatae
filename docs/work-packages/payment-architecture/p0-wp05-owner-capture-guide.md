# P0-WP05 — Owner's Step-by-Step Paddle Sandbox Fixture Capture Guide

- **Plan:** `docs/plans/payment-architecture.md` (section 7, Phase 0)
- **Work Package Reference:** `docs/work-packages/payment-architecture/p0-wp05-paddle-fixtures.md`
- **Audience:** Product Owner
- **Execution Principle:** **Zero Lovable Actions.** The already-deployed Spike A function (`payment-webhook`) handles HTTP delivery automatically. The owner copies raw JSON payloads directly from Paddle's sandbox dashboard under the configured notification destination logs. No secret configuration or capture build in Lovable is needed.

---

## 1. Overview & Capture Status

To build the Paddle adapter and contract tests with exact fidelity, we capture real JSON webhook payloads from the Paddle Billing Sandbox.

- **Required Fixture Count:** 12 required fixture files resulting from required lifecycle scenarios (Scenarios 1, 2, 3a, 3b, 3c, 5, 6, 7, 8, 10a, 10b, and 13); the gate requirement stays "at least 10" scrubbed fixtures, and updated-adjustment files are bonus.
- **Target Fixture Directory:** `docs/contracts/fixtures/paddle/`
- **Failure Recovery:** If any scenario fails or an event payload cannot be captured, the owner notes the gap in the work package notes, re-attempts the scenario with a fresh test transaction or subscription, and does not proceed to P2-WP03 deployment until all required fixtures are committed and verified.
- **Strict Security Guardrail:** **Never paste `pdl_ntfset_` (notification webhook secret) or `pdl_sdbx_apikey_` (sandbox API key) values into any agent, document, or chat.**
- **Private Token Guardrail:** **NEVER commit, log or paste the hosted checkout URL (containing private `hsc_` token). Always use the placeholder `<HOSTED_CHECKOUT_URL>`. Scrub any real owner emails from URLs or payloads.**

### Verified Capture Status (Owner-Confirmed on Screen)

- [x] **VERIFIED (Dashboard Payment Link Behavior):** The Paddle Sandbox dashboard rejects `http://localhost:8000/checkout.html` as the Default payment link with the error message: `"Enter a valid URL"` (text states the domain must be approved). Localhost is therefore not viable for direct checkout.
- [x] **VERIFIED (Hosted Checkout Route):** Creating a hosted checkout in the Paddle Sandbox dashboard (**Paddle** → **Checkout** → **Hosted checkouts**; name "Eatae capture"; default price Menu Pass; redirect `https://example.com/thanks`) produces a URL of the format `https://sandbox-pay.paddle.io/hsc_...`. If navigated to alone, it displays `"Something went wrong"`. Setting that exact URL as the **Default payment link** (**Paddle** → **Checkout** → **Checkout settings**) fixes this error immediately.
- [x] **VERIFIED (Price Parameter Overrides):** Appending `?price_id=<seeded id>` to `<HOSTED_CHECKOUT_URL>` loads the exact seeded product and price for all five catalog IDs.
- [x] **VERIFIED (Successful Checkout & Redirect):** A standard test-card (`4242...`) checkout succeeds and redirects to the configured redirect URL with `transaction_id`, `customer_email`, and `paddle_customer_id` query parameters.
- [x] **VERIFIED (Notification Destination Requirement):** After a purchase and refund request, no events appear in the dashboard if no notification destination has been created (**Developer Tools** → **Notifications** displays `"No notification destinations yet"` and **Simulations** displays `"No simulations yet"`). Paddle does not provide a global standalone event log. In Paddle Billing, notifications are logged strictly per destination ([Paddle Docs — How Webhooks Work](https://development-docs.paddle.dev/webhooks/about/how-webhooks-work/) and [Paddle Docs — Subscribing to Seller Alerts](https://www.paddle.com/help/sell/set-up-subscriptions/subscribing-to-seller-alerts-via-emailwebhook)). Therefore, creating a webhook notification destination is a MANDATORY prerequisite before capturing any scenario. Events emitted before destination creation are lost and not reused.
- [x] **VERIFIED (Refund Click Path):** Navigation path: **Transactions** → click transaction row to open detail page → **Action** → **Refund transaction** → **New refund** → **Continue to review** → **Request refund** (displays badge `"Full refund requested"`).
- [ ] **UNVERIFIED (All Remaining Unexecuted Scenarios):** Any scenario not yet executed remains UNVERIFIED.

> [!NOTE]
> **Notes for adapter authors:** See [Adapter mapping rules in docs/contracts/payment-adapter.md](../../contracts/payment-adapter.md#adapter-mapping-rules-provisional-until-the-p1-wp06-freeze) for normalization invariants governing all fixtures.

---

## 2. Infrastructure & Delivery Mechanism (Zero Lovable Actions)

Paddle delivers events to the configured webhook destination. The owner inspects and copies the raw JSON payload directly from the destination's delivery log:

```mermaid
flowchart LR
    A["Paddle Sandbox Hosted Checkout<br/>(?price_id=&lt;seeded_id&gt;)"] -->|"Transaction / Subscription"| B["Paddle Billing Engine"]
    B -->|"Webhook POST"| C["Deployed Spike A Endpoint<br/>/functions/v1/payment-webhook/paddle<br/>(returns 200 OK)"]
    B -->|"Developer Tools → Notifications<br/>View logs → View details"| D["Owner copies raw JSON payload"]
    D -->|"Paste to Antigravity"| E["Antigravity Scrubs PII"]
    E -->|"docs/contracts/fixtures/paddle/"| F["Committed Test Fixtures"]
```

### Deployed Spike Verification (Plan Risk R7)

The Spike A edge function is already live on the hosted platform, accepts unauthenticated webhook requests without JWT, hashes the body with SHA-256 for integrity verification, returns HTTP 200 OK, and writes zero database records:

1. **`supabase/config.toml` (lines 23–24):**
   ```toml
   [functions.payment-webhook]
   verify_jwt = false
   ```
2. **Endpoint Probe Output:**
   A test POST to `https://yityvtolpcpbmxqnddan.supabase.co/functions/v1/payment-webhook/paddle` returns:
   `{"ok":true,"version":"spike-a-v1","provider":"paddle","source":"path","pathname":"/payment-webhook/paddle","bodyLength":14,"bodySha256":"..."}`
   No unified webhook or database-writing function sits behind this path; test events cannot contaminate production data (Plan Risk R7).

---

## 3. Mandatory One-Time Setup

### Step A: Create Notification Destination (MANDATORY)

Because Paddle does not log events without an active destination, complete this step before executing any test checkout:

1. Sign in to the Paddle Sandbox Dashboard at `https://sandbox-vendors.paddle.com`.
2. Navigate to **Developer Tools** → **Notifications**.
3. Click **New destination**.
4. Configure destination settings:
   - **Destination type:** Webhook
   - **URL:** `https://yityvtolpcpbmxqnddan.supabase.co/functions/v1/payment-webhook/paddle`
   - **Events:** Select **All events** (or select all `transaction.*`, `subscription.*`, `adjustment.*`, `customer.*`, `address.*` events).
   - **Secret key:** A secret key is automatically generated. **Do NOT copy, commit, or paste this secret key.**
5. Save the destination.

### Step B: Configure Hosted Checkout and Default Payment Link

1. Navigate to **Paddle** → **Checkout** → **Hosted checkouts**.
2. Create a hosted checkout named `"Eatae capture"`:
   - **Default price:** Menu Pass (`pri_01m6jmyx4dzt8jm95ddzf49ete`)
   - **Redirect URL:** `https://example.com/thanks`
3. Copy the resulting hosted checkout URL (`https://sandbox-pay.paddle.io/hsc_...`). **NEVER paste this private URL anywhere; use `<HOSTED_CHECKOUT_URL>` as placeholder.**
4. Navigate to **Paddle** → **Checkout** → **Checkout settings**.
5. Set the **Default payment link** to that exact `<HOSTED_CHECKOUT_URL>`. Save changes.

### Step C: Verify Catalog Prices

Confirm the 5 seeded catalog prices exist under **Catalog** → **Prices**:

- **Menu Pass ($4.99):** `pri_01m6jmyx4dzt8jm95ddzf49ete`
- **Home Chef Monthly ($9.99):** `pri_01m6jn1q648sj4h0r3shh82ywz`
- **Home Chef Annual ($99.00):** `pri_01m6jn43je4f4tdzgxwcyrq6rd`
- **Pro Host Monthly ($19.99):** `pri_01m6jn6rfrr23dv49zhf8nhvb0`
- **Pro Host Annual ($199.00):** `pri_01m6jn84ajzmm2ags5vsrzve52`

---

## 4. How to Extract Event Payloads

For each scenario:

1. Open the hosted checkout URL with the desired `?price_id=<seeded_id>`.
2. Complete or fail the checkout using standard test cards.
3. Open **Developer Tools** → **Notifications**.
4. Click the options menu (`...`) next to the destination created in Step A → click **View logs**.
5. Locate the event with the expected `event_type` and timestamp.
6. Click **View details** to view the full JSON payload.
7. Copy the raw JSON payload and stage it for Antigravity.

---

## 5. Scenario Matrix & Click Paths

### Scenario 1 — Menu Pass One-Time Checkout

- **Checkout URL:** `<HOSTED_CHECKOUT_URL>?price_id=pri_01m6jmyx4dzt8jm95ddzf49ete`
- **Card:** Test card `4242 4242 4242 4242`, any future expiry, any 3-digit CVC, postal code `90210`.
- **Expected Event Type:** `transaction.completed`
- **Fixture Name:** `transaction-completed-menu-pass-01.json`

### Scenario 2 — Payment Failure

- **Checkout URL:** `<HOSTED_CHECKOUT_URL>?price_id=pri_01m6jmyx4dzt8jm95ddzf49ete`
- **Card:** Test card ending in `0002` (declined) or `0069` (failure).
- **Expected Event Type:** `transaction.payment_failed`
- **Fixture Name:** `transaction-payment-failed-01.json`

### Scenario 3 — Subscription Start (Home Chef Monthly)

- **Checkout URL:** `<HOSTED_CHECKOUT_URL>?price_id=pri_01m6jn1q648sj4h0r3shh82ywz`
- **Card:** Test card `4242 4242 4242 4242`.
- **Expected Event Types:**
  - `transaction.completed` → `transaction-completed-subscription-01.json`
  - `subscription.created` → `subscription-created-01.json`
  - `subscription.activated` → `subscription-activated-01.json`

### Scenario 5 — Subscription Upgrade (to Pro Host Monthly)

- **Click Path:** In dashboard, go to **Subscriptions** → select Subscription A → click **Update subscription** / change price to Pro Host Monthly (`pri_01m6jn6rfrr23dv49zhf8nhvb0`) with immediate proration.
- **Expected Event Type:** `subscription.updated`
- **Fixture Name:** `subscription-updated-upgrade-01.json`

### Scenario 6 — Billing Cycle Change (Monthly to Annual)

- **Click Path:** Go to **Subscriptions** → select Subscription A → change price to Pro Host Annual (`pri_01m6jn84ajzmm2ags5vsrzve52`) with immediate proration.
- **Expected Event Type:** `subscription.updated`
- **Fixture Name:** `subscription-updated-cycle-change-01.json`

### Scenario 7 — Scheduled Cancellation

- **Click Path:** Go to **Subscriptions** → select Subscription A → click **Cancel subscription** → choose schedule cancellation at next billing date.
- **Expected Event Type:** `subscription.updated` (carrying `scheduled_change.action = "cancel"`)
- **Fixture Name:** `subscription-cancel-scheduled-01.json`

### Scenario 8 — Resume Subscription

- **Click Path:** Go to **Subscriptions** → select Subscription A → click **Resume subscription** (clears scheduled cancellation).
- **Expected Event Type:** `subscription.updated` (carrying `scheduled_change = null`)
- **Fixture Name:** `subscription-resumed-01.json`

### Scenario 10a — Refund Menu Pass

- **Click Path:** Go to **Transactions** → select Menu Pass transaction from Scenario 1 → **Action** → **Refund transaction** → **New refund** → full refund → **Continue to review** → **Request refund**.
- **Expected Event Types:**
  - `adjustment.created` → `adjustment-refund-menu-pass-01.json`
  - `adjustment.updated` (status `approved`, emitted after approval cycle) → `adjustment-refund-menu-pass-updated-01.json` (bonus)

### Scenario 10b — Refund Subscription

- **Click Path:** Go to **Transactions** → select initial Subscription transaction from Scenario 3 → **Action** → **Refund transaction** → **New refund** → full refund → **Continue to review** → **Request refund**.
- **Expected Event Types:**
  - `adjustment.created` → `adjustment-refund-subscription-01.json`
  - `adjustment.updated` (status `approved`) → `adjustment-refund-subscription-updated-01.json` (bonus)

### Scenario 13 — Immediate Subscription Cancellation

- **Click Path:** Go to **Subscriptions** → select Subscription A → click **Cancel subscription** → choose immediate cancellation.
- **Expected Event Type:** `subscription.canceled`
- **Fixture Name:** `subscription-canceled-01.json`

---

## 6. End of Capture: Disable Destination

Once all 12 required fixtures have been collected and verified by Antigravity:

1. Navigate to **Developer Tools** → **Notifications**.
2. Click the options menu (`...`) next to the webhook destination → select **Disable destination**.
3. Leave the destination disabled. **Do NOT delete the destination** until the fixtures pull request is formally merged by the architect.

---

## 7. Troubleshooting & Real Dashboard Messages

| Issue / Dashboard Message                                                            | Cause                                                                              | Resolution                                                                                                                              |
| :----------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| `"Enter a valid URL"` (when entering `http://localhost:...` as Default payment link) | The dashboard requires an approved domain; localhost is rejected in the UI.        | Use the verified hosted checkout route (`<HOSTED_CHECKOUT_URL>`).                                                                       |
| `"Something went wrong"` (when opening `<HOSTED_CHECKOUT_URL>`)                      | The hosted checkout URL has not been registered as the Default payment link.       | Set the hosted checkout URL as the **Default payment link** under **Checkout** → **Checkout settings**.                                 |
| `"No notification destinations yet"` / No events appear after purchase               | Paddle logs notifications strictly per destination; no global event stream exists. | Complete **Step A** first to create a webhook notification destination. Events emitted before destination creation cannot be recovered. |
| Duplicate adjustment rejected                                                        | A refund adjustment is already pending approval for this transaction.              | Wait up to 15 minutes for the scheduled approval cycle to emit `adjustment.updated`.                                                    |

---

## 8. Documented Dead End: `paddle-sandbox-checkout.html`

The local static helper page (`docs/work-packages/payment-architecture/tools/paddle-sandbox-checkout.html`) was designed to initialize `Paddle.js` locally. Because the dashboard rejects localhost URLs as Default payment links, this helper is kept only as historical documentation of an unviable sandbox route and is not used in the capture workflow.
