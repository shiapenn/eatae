# P0-WP05 — Spike C: Paddle sandbox fixtures

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** P0-WP02, P0-WP03 · **Estimate:** 1 days
- **Status:** in-progress
- **Gate type:** both
- **Actor:** Owner (Paddle dashboard), Antigravity (procedure, scrub and commit)

## Goal

Capture at least 10 real Paddle sandbox webhook payloads covering purchase, subscription, cancel and refund, and store them scrubbed as contract fixtures (12 required payloads defined).

> [!NOTE]
> **Phase 0 Gate Status & Deferral:** Phase 0 gate signed by the owner and the architect on 8 Nov 2026 with ONE deferral: Paddle sandbox fixtures (0 of at least 10 stored) must exist before P2-WP03 deploys the unified payment-webhook function; they are not needed for P2-WP01, WP02 or WP04 to WP06 (Stripe re-expression, no Paddle code).
>
> **Notes for adapter authors:** See [Adapter mapping rules in docs/contracts/payment-adapter.md](../../contracts/payment-adapter.md#adapter-mapping-rules-provisional-until-the-p1-wp06-freeze) for how captured fixture payloads must map into normalized contract structures (including refund amount semantics and customer linkage).

## Capture & Scrubbing Procedure (Authoritative — Do Not Deploy Anything Until Owner Starts Capture)

### 1. Required Paddle Sandbox Events (12 Required Payloads across Scenarios 1, 2, 3a, 3b, 3c, 5, 6, 7, 8, 10a, 10b, 13)

Capture raw JSON webhook bodies from Paddle Billing Sandbox across the following lifecycle scenarios (the dashboard copy gives bodies only; tests sign them with a test secret):

|    #    | Scenario                                                                                                                                          | Expected Paddle Event Type(s)                                 | Target Fixture Filename (`docs/contracts/fixtures/paddle/`)                                     | Required/Optional           |
| :-----: | :------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------ | :---------------------------------------------------------------------------------------------- | :-------------------------- |
|  **1**  | One-off Menu Pass checkout completed ($4.99 USD, `pri_01m6jmyx4dzt8jm95ddzf49ete`)                                                                | `transaction.completed`                                       | `transaction-completed-menu-pass-01.json`                                                       | Required                    |
|  **2**  | One-off Menu Pass payment failed ($4.99 USD, `pri_01m6jmyx4dzt8jm95ddzf49ete`)                                                                    | `transaction.payment_failed`                                  | `transaction-payment-failed-01.json`                                                            | Required                    |
| **3a**  | Subscription start transaction (Home Chef monthly $9.99 USD, `pri_01m6jn1q648sj4h0r3shh82ywz`) — creates **Subscription A**                       | `transaction.completed`                                       | `transaction-completed-subscription-01.json`                                                    | Required                    |
| **3b**  | Subscription created — Subscription A                                                                                                             | `subscription.created`                                        | `subscription-created-01.json`                                                                  | Required                    |
| **3c**  | Subscription activated — Subscription A                                                                                                           | `subscription.activated`                                      | `subscription-activated-01.json`                                                                | Required                    |
|  **4**  | _(OPTIONAL)_ Subscription renewal simulation — Subscription A (UNVERIFIED in dashboard docs)                                                      | `subscription.updated`                                        | `subscription-updated-renewal-01.json`                                                          | Optional                    |
|  **5**  | Plan upgrade — Subscription A (Home Chef monthly → Pro Host monthly $19.99 USD, `pri_01m6jn6rfrr23dv49zhf8nhvb0`) with immediate proration        | `subscription.updated`                                        | `subscription-updated-upgrade-01.json`                                                          | Required                    |
|  **6**  | Billing cycle change — Subscription A (Pro Host monthly → Pro Host annual $199.00 USD, `pri_01m6jn84ajzmm2ags5vsrzve52`) with immediate proration | `subscription.updated`                                        | `subscription-updated-cycle-change-01.json`                                                     | Required                    |
|  **7**  | Cancel at period end — Subscription A (Pro Host annual, scheduled cancellation)                                                                   | `subscription.updated` (`scheduled_change.action = "cancel"`) | `subscription-cancel-scheduled-01.json`                                                         | Required                    |
|  **8**  | Resume before period end — Subscription A (clear `scheduled_change`)                                                                              | `subscription.updated` (`scheduled_change = null`)            | `subscription-resumed-01.json`                                                                  | Required                    |
|  **9**  | _(OPTIONAL)_ Renewal payment failure / past due — Subscription A (UNVERIFIED in dashboard docs)                                                   | `subscription.past_due`                                       | `subscription-past-due-01.json`                                                                 | Optional                    |
| **10a** | Full or partial refund for Menu Pass (Scenario 1 Transaction) — copy every `adjustment.*` event                                                   | `adjustment.created` (and `adjustment.updated` if approved)   | `adjustment-refund-menu-pass-01.json` (and `adjustment-refund-menu-pass-updated-01.json`)       | Required (updated is bonus) |
| **10b** | Full or partial refund for Subscription (Scenario 3a Transaction) — copy every `adjustment.*` event                                               | `adjustment.created` (and `adjustment.updated` if approved)   | `adjustment-refund-subscription-01.json` (and `adjustment-refund-subscription-updated-01.json`) | Required (updated is bonus) |
| **11**  | _(OPTIONAL)_ Chargeback / dispute simulation (UNVERIFIED in dashboard docs)                                                                       | `adjustment.created` (`action = "chargeback"`)                | `adjustment-chargeback-01.json`                                                                 | Optional                    |
| **12**  | _(OPTIONAL)_ Cycle change annual to monthly scheduled at period end                                                                               | `subscription.updated`                                        | `subscription-updated-cycle-to-monthly-01.json`                                                 | Optional                    |
| **13**  | Immediate cancellation — Subscription A                                                                                                           | `subscription.canceled` (and `subscription.updated` if shown) | `subscription-canceled-01.json`                                                                 | Required                    |

### 2. Mandatory Scrubbing Rules (Zero PII or Secrets in Git)

Before any captured payload is staged or committed to the repository, replace every sensitive or account-identifying field while preserving JSON structure, field types, and relational consistency across fixtures:

1. **Emails:** Replace any email address with synthetic `@example.test` addresses (e.g., `"buyer-01@example.test"`).
2. **Personal names & business names:** Replace buyer/cardholder/business names with `"Test Buyer"` / `"Test Company"`.
3. **Billing addresses, postal codes & tax IDs:** Replace street/city/postal fields with synthetic placeholders (`"country_code": "US"`, `"postal_code": "10001"`, `"city": "New York"`, `"first_line": "100 Test St"`) and tax/VAT identifiers with `"TAX_ID_SCRUBBED"`.
4. **IP addresses & user agents:** Replace any client IP with `"192.0.2.1"` (RFC 5737 TEST-NET-1) and user agents with `"Mozilla/5.0 (Test)"`.
5. **Real account / seller / payment-method identifiers:**
   - Keep Paddle prefixes (`evt_`, `txn_`, `sub_`, `ctm_`, `pri_`, `pro_`, `adj_`, `add_`, `biz_`) so prefix validation works, but replace the random alphanumeric suffix if it identifies a real seller account or card fingerprint with deterministic 26-char lowercase alphanumeric test suffixes (e.g., `ctm_01h00000000000000000000001`, `sub_01h00000000000000000000001`), keeping foreign-key references (`customer_id`, `subscription_id`, `transaction_id`, `price_id`) consistent across related fixtures.
   - Replace card last4/fingerprint/URLs containing signed tokens with synthetic values (`"last4": "4242"`, `"https://sandbox-checkout.paddle.test/receipt/txn_01h00000000000000000000001"`).
   - Keep `custom_data.user_id` and `custom_data.payment_id` as deterministic test UUIDs (`"a0000000-0000-4000-8000-000000000001"`, `"b0000000-0000-4000-8000-000000000001"`).
6. **Secrets & signatures:** Never commit the real Paddle sandbox webhook secret (`pdl_ntfset_...`). After scrubbing the JSON payload, compute a fresh `Paddle-Signature` header (`ts=<unix>;h1=<hmac>`) in tests using the unit-test secret (`pdl_ntfset_test_secret`) and the P0-WP04 Web Crypto verifier.

### 3. Storage & Verification Layout

- Store scrubbed JSON payloads under `docs/contracts/fixtures/paddle/<fixture-name>.json`.
- Include `docs/contracts/fixtures/paddle/README.md` mapping each filename to its scenario number, Paddle `event_type`, key fields (`custom_data`, status, amounts), and the date captured across the 12 required files:
  1. `transaction-completed-menu-pass-01.json` (Scenario 1)
  2. `transaction-payment-failed-01.json` (Scenario 2)
  3. `transaction-completed-subscription-01.json` (Scenario 3a)
  4. `subscription-created-01.json` (Scenario 3b)
  5. `subscription-activated-01.json` (Scenario 3c)
  6. `subscription-updated-upgrade-01.json` (Scenario 5)
  7. `subscription-updated-cycle-change-01.json` (Scenario 6)
  8. `subscription-cancel-scheduled-01.json` (Scenario 7)
  9. `subscription-resumed-01.json` (Scenario 8)
  10. `adjustment-refund-menu-pass-01.json` (Scenario 10a)
  11. `adjustment-refund-subscription-01.json` (Scenario 10b)
  12. `subscription-canceled-01.json` (Scenario 13)
      plus optional/bonus files (`adjustment-refund-menu-pass-updated-01.json`, `adjustment-refund-subscription-updated-01.json`, `subscription-updated-renewal-01.json`, `subscription-past-due-01.json`, `adjustment-chargeback-01.json`, `subscription-updated-cycle-to-monthly-01.json`).
- Run an automated scrub check (`git grep` for real email domains, `pdl_`, live keys, or non-RFC-5737 IPs) and verify every fixture parses and passes `verifyPaddleWebhookSignature` when signed with the test secret.

## Tasks

- [x] Document the capture procedure, required event matrix, scrubbing rules, and storage path (`docs/contracts/fixtures/paddle/`) in this WP and the owner guide without deploying anything.
- [ ] Owner registers the sandbox notification destination in Paddle pointing at the deployed Spike A endpoint (`https://<project-ref>.supabase.co/functions/v1/payment-webhook/paddle-sandbox`, subscribing to all events).
- [x] Owner executes the required lifecycle scenarios (Scenarios 1, 2, 3a, 3b, 3c, 5, 6, 7, 8, 10a, 10b, 13 = 12 required payloads) and copies raw JSON payloads from Paddle's Event Log.
- [x] Antigravity removes personal data and secrets (emails, names, addresses, IPs), keeps IDs consistent, and commits the scrubbed fixtures to `docs/contracts/fixtures/paddle/<fixture-name>.json` with a README mapping.
- [x] Verify each fixture passes P0-WP04 signature verification with a re-signed test secret.

## Exit gate

- [x] At least 10 scrubbed fixtures committed under `docs/contracts/fixtures/paddle/` (12 required captured across Scenarios 1, 2, 3a, 3b, 3c, 5, 6, 7, 8, 10a, 10b, 13; deferred: deadline is before P2-WP03 deploys the unified payment-webhook function; not needed for P2-WP01, WP02, WP04–WP06)
- [x] Scrub check (no emails, names, addresses, IPs or secrets) passes

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp05.md

## Committed Fixture Coverage (12 Required Scenarios)

| Scenario | Event Type                                | Fixture File                                                                                  | Committed |
| -------- | ----------------------------------------- | --------------------------------------------------------------------------------------------- | --------- |
| 1        | `transaction.completed`                   | `transaction-completed-menu-pass-01.json`                                                     | yes       |
| 2        | `transaction.payment_failed`              | `transaction-payment-failed-01.json`                                                          | yes       |
| 3a       | `transaction.completed`                   | `transaction-completed-subscription-01.json`                                                  | yes       |
| 3b       | `subscription.created`                    | `subscription-created-01.json`                                                                | yes       |
| 3c       | `subscription.activated`                  | `subscription-activated-01.json`                                                              | yes       |
| 5        | `subscription.updated`                    | `subscription-updated-upgrade-01.json`                                                        | yes       |
| 6        | `subscription.updated`                    | `subscription-updated-cycle-change-01.json`                                                   | yes       |
| 7        | `subscription.updated (scheduled cancel)` | `subscription-cancel-scheduled-01.json`                                                       | yes       |
| 8        | `subscription.updated (resumed)`          | `subscription-resumed-01.json`                                                                | yes       |
| 10a      | `adjustment.created / adjustment.updated` | `adjustment-refund-menu-pass-01.json` (+ `adjustment-refund-menu-pass-updated-01.json`)       | yes       |
| 10b      | `adjustment.created / adjustment.updated` | `adjustment-refund-subscription-01.json` (+ `adjustment-refund-subscription-updated-01.json`) | yes       |
| 13       | `subscription.canceled`                   | `subscription-canceled-01.json`                                                               | yes       |

Additional committed bonus fixtures (4): `transaction-completed-subscription-upgrade-01.json`, `transaction-completed-subscription-cycle-change-01.json`, `customer-created-01.json`, `transaction-updated-01.json` (18 JSON files total).

### Scenarios Without a Committed Fixture (Optional / Unverified)

- **Scenario 4:** Subscription renewal (`transaction.completed` with `origin = "subscription_recurring"` / `subscription.updated` renewal).
- **Scenario 9:** Renewal payment failure / delinquency (`subscription.past_due`).
- **Scenario 11:** Chargeback / dispute adjustments (`adjustment.created` / `adjustment.updated` for `chargeback`, `chargeback_warning`, `chargeback_reverse`).
- **Scenario 12:** Annual-to-monthly billing cycle change (`subscription.updated`).
