# P0-WP05 — Owner's Step-by-Step Paddle Sandbox Fixture Capture Guide

- **Plan:** `docs/plans/payment-architecture.md` (section 7, Phase 0)
- **Work Package Reference:** `docs/work-packages/payment-architecture/p0-wp05-paddle-fixtures.md`
- **Audience:** Product Owner
- **Execution Rule:** **Do not deploy anything now.** This guide documents the exact dashboard actions, webhook receipt flow, and scrubbing procedure for when the capture window is scheduled.

---

## 1. Overview & Objective

To build the Paddle adapter and contract tests safely without guessing, we capture real JSON webhook payloads from the Paddle Sandbox.

- **Goal:** Capture at least 10 distinct event payloads across the full customer lifecycle (checkout, renewal, upgrades, cancellation, past-due, refunds, disputes).
- **Target Fixture Directory:** `docs/contracts/fixtures/paddle/`
- **Zero-Secret Rule:** No real customer emails, personal names, IP addresses, or Paddle webhook secret keys may ever be committed to git.

---

## 2. Infrastructure & Receipt Mechanism

```mermaid
flowchart LR
    A["Paddle Sandbox Dashboard<br/>(Owner clicks)"] -->|"Webhook POST (HTTPS)"| B["payment-webhook Edge Function<br/>/functions/v1/payment-webhook/paddle"]
    B -->|"Capture Mode: Raw Body"| C["Temporary Capture Storage /<br/>Paddle Event Delivery Logs"]
    C -->|"Extract Raw JSON"| D["Antigravity Scrubbing & Re-signing"]
    D -->|"Deterministic Fixtures"| E["docs/contracts/fixtures/paddle/"]
```

1. **Receiving Endpoint:**
   - URL: `https://<project-ref>.supabase.co/functions/v1/payment-webhook/paddle`
   - Method: `POST`
   - Signature Header: `Paddle-Signature: ts=<timestamp>;h1=<hmac>`
2. **How Webhooks Are Received:**
   - The unified webhook function validates the `Paddle-Signature` header against the sandbox webhook secret.
   - In standard mode, the function logs only event metadata (event ID, event type, SHA-256 body hash) to prevent sensitive payloads in application logs.
   - In temporary **Capture Mode**, the raw body is saved to a restricted capture table or extracted directly from Paddle's **Notification History** in the sandbox dashboard.
3. **Capture Storage & Teardown:**
   - Raw payloads exist only during the active capture session.
   - Once Antigravity scrubs the payloads into fixtures, all temporary capture rows are truncated, and the standard non-capturing edge function is redeployed.

---

## 3. Tooling & Lovable Build Mode Boundaries

| Task                                  | Actor           | Requires Lovable Build Mode? | Notes                                                                  |
| :------------------------------------ | :-------------- | :--------------------------: | :--------------------------------------------------------------------- |
| **Dashboard simulation clicks**       | Owner           |            **No**            | Performed directly in the Paddle Sandbox Dashboard.                    |
| **Add sandbox webhook secret**        | Owner / Lovable |           **Yes**            | Lovable project settings → Supabase Secrets (`PADDLE_WEBHOOK_SECRET`). |
| **Deploy temporary capture function** | Lovable         |           **Yes**            | Deploys Edge Function with capture logging enabled.                    |
| **Scrubbing & fixture re-signing**    | Antigravity     |            **No**            | Performed locally in IDE; commits scrubbed files to git.               |
| **Redeploy non-capturing function**   | Lovable         |           **Yes**            | Restores production-grade, metadata-only logging.                      |

> [!CAUTION]
> **Do not deploy anything today.** Lovable build mode is only invoked when the capture session is formally opened.

---

## 4. Step-by-Step Owner Dashboard Actions

### Step A: Configure Webhook Destination in Paddle Sandbox

1. Sign in to the **Paddle Sandbox Dashboard** (`https://sandbox-vendors.paddle.com`).
2. Navigate to **Developer tools** → **Notifications**.
3. Click **Add destination**.
4. Set **URL** to: `https://<project-ref>.supabase.co/functions/v1/payment-webhook/paddle` (or the local forwarder if running locally).
5. Set **Notification type** to **Webhook**.
6. Under **Events**, subscribe to:
   - `transaction.completed`, `transaction.paid`, `transaction.payment_failed`
   - `subscription.created`, `subscription.activated`, `subscription.updated`, `subscription.past_due`, `subscription.canceled`
   - `adjustment.created`, `adjustment.updated`
7. Save the destination and copy the **Webhook Secret Key** (`pdl_ntfset_...`) to provide to Lovable's secret configuration.

---

### Step B: Execute the 10+ Lifecycle Scenarios

Run each scenario in order. After each step, note the **Event ID** (`evt_...`) from **Developer tools** → **Notifications** → **Event log** (or Webhook deliveries).

|   #    | Scenario                    | Dashboard / Checkout Action                                                                                                   | Expected Event Type                                               | Target Fixture Name                                                                |
| :----: | :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| **1**  | **Menu Pass Purchase**      | Open checkout for Menu Pass ($4.99, `pri_...001`) with test card `4242...`.                                                   | `transaction.completed`                                           | `transaction-completed-menu-pass-01.json`                                          |
| **2**  | **Payment Failure**         | Open checkout for Menu Pass using a test decline card (e.g., `4000 0000 0000 0002`).                                          | `transaction.payment_failed`                                      | `transaction-payment-failed-01.json`                                               |
| **3**  | **Subscription Start**      | Open checkout for Home Chef Monthly ($9.99, `pri_...002`) with test card.                                                     | `transaction.completed` + `subscription.created`                  | `subscription-created-01.json`<br/>`transaction-completed-subscription-01.json`    |
| **4**  | **Subscription Renewal**    | In **Subscriptions**, select the subscription from Step 3 → Click **Simulate renewal** / **Charge payment**.                  | `transaction.completed` + `subscription.updated`                  | `subscription-updated-renewal-01.json`                                             |
| **5**  | **Plan Upgrade**            | In **Subscriptions**, change plan from Home Chef Monthly to Pro Host Monthly ($19.99, `pri_...004`) with immediate proration. | `subscription.updated`                                            | `subscription-updated-upgrade-01.json`                                             |
| **6**  | **Cycle Change**            | In **Subscriptions**, update billing interval from Monthly to Annual ($95.88, `pri_...003`).                                  | `subscription.updated`                                            | `subscription-updated-cycle-change-01.json`                                        |
| **7**  | **Cancel at Period End**    | In **Subscriptions**, click **Cancel subscription** → Select **At the end of the billing period**.                            | `subscription.updated` (`scheduled_change.action = "cancel"`)     | `subscription-cancel-scheduled-01.json`                                            |
| **8**  | **Resume Subscription**     | In **Subscriptions**, click **Resume subscription** (clearing scheduled cancellation before period end).                      | `subscription.updated` (`scheduled_change = null`)                | `subscription-resumed-01.json`                                                     |
| **9**  | **Renewal Past Due**        | Simulate a failed recurring renewal payment (expired/declined card attached).                                                 | `subscription.past_due`                                           | `subscription-past-due-01.json`                                                    |
| **10** | **Refund (Full / Partial)** | In **Transactions**, select the Menu Pass or Subscription transaction → Click **Refund** → Select full or partial amount.     | `adjustment.created` / `adjustment.updated` (`action = "refund"`) | `adjustment-refund-menu-pass-01.json`<br/>`adjustment-refund-subscription-01.json` |
| **11** | **Dispute / Chargeback**    | In **Transactions**, simulate a chargeback/dispute if available in sandbox tools.                                             | `adjustment.created` (`action = "chargeback"`)                    | `adjustment-chargeback-01.json`                                                    |

---

## 5. Storage, Scrubbing, and Verification Flow

1. **Payload Extraction:**
   - Owner or developer exports raw JSON payloads from Paddle Sandbox **Event log** (or the temporary capture storage).
2. **Scrubbing Rules (Handled by Antigravity):**
   - **Emails:** Scrubbed to synthetic `buyer-NN@example.test`.
   - **Names & Entities:** Replaced with `"Test Buyer"` and `"Test Company"`.
   - **Addresses & Tax IDs:** Replaced with generic US address (`100 Test St, New York, NY 10001`) and `"TAX_ID_SCRUBBED"`.
   - **IP Addresses:** Replaced with RFC 5737 TEST-NET address (`192.0.2.1`).
   - **Identifiers:** Realistic Paddle prefixes preserved (`sub_`, `txn_`, `ctm_`, `pri_`, `adj_`), with consistent deterministic synthetic IDs across related fixtures.
   - **Signatures & Secrets:** Live webhook secret removed. Fresh `Paddle-Signature` header generated in test suite using test secret (`pdl_ntfset_test_secret`) and the Web Crypto verifier.
3. **Storage:**
   - Saved under `docs/contracts/fixtures/paddle/<fixture-name>.json`.
   - Accompanied by a `README.md` cataloging scenario numbers, event types, and key payload attributes.
4. **Verification:**
   - Run automated scrub-check script: grep for real domain names, personal identifiers, or live secret keys.
   - Run unit test suite: assert every fixture parses cleanly and verifies against the HMAC verification function.
5. **Teardown:**
   - Drop/truncate any temporary capture database rows.
   - Lovable redeploys standard non-capturing `payment-webhook`.
