# P0-WP05 — Spike C: Paddle sandbox fixtures

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** P0-WP02, P0-WP03 · **Estimate:** 1 days
- **Status:** in-progress
- **Gate type:** both
- **Actor:** Owner (Paddle dashboard), Lovable (deploy, secret), Antigravity (procedure, scrub and commit)

## Goal

Capture at least 10 real Paddle sandbox webhook payloads covering purchase, subscription, cancel and refund, and store them scrubbed as contract fixtures.

> [!NOTE]
> **Phase 0 Gate Status & Deferral:** Phase 0 gate signed by the owner and the architect on 8 Nov 2026 with ONE deferral: Paddle sandbox fixtures (0 of at least 10 stored) must exist before P2-WP03 deploys the unified payment-webhook function; they are not needed for P2-WP01, WP02 or WP04 to WP06 (Stripe re-expression, no Paddle code).

## Capture & Scrubbing Procedure (Authoritative — Do Not Deploy Anything Until Owner Starts Capture)

### 1. Required Paddle Sandbox Events (Minimum 10 Payloads)

Capture raw JSON webhook bodies and `Paddle-Signature` headers from Paddle Billing Sandbox across the following lifecycle scenarios:

| #   | Scenario                                                                                                                 | Expected Paddle Event Type(s)                                     | Target Fixture Filename (`docs/contracts/fixtures/paddle/`)                     |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | One-off Menu Pass checkout completed ($4.99 USD, `pri_01m6jmyx4dzt8jm95ddzf49ete`)                                       | `transaction.completed`                                           | `transaction-completed-menu-pass-01.json`                                       |
| 2   | One-off Menu Pass payment failed ($4.99 USD, `pri_01m6jmyx4dzt8jm95ddzf49ete`)                                           | `transaction.payment_failed`                                      | `transaction-payment-failed-01.json`                                            |
| 3   | Subscription start (Home Chef monthly $9.99 USD, `pri_01m6jn1q648sj4h0r3shh82ywz`) — creates **Subscription A**          | `transaction.completed` + `subscription.created`                  | `subscription-created-01.json`, `transaction-completed-subscription-01.json`    |
| 4   | _(OPTIONAL)_ Subscription renewal simulation — Subscription A (UNVERIFIED in dashboard docs)                             | `transaction.completed` + `subscription.updated`                  | `subscription-updated-renewal-01.json`                                          |
| 5   | Plan upgrade — Subscription A (Home Chef monthly → Pro Host monthly $19.99 USD, `pri_01m6jn6rfrr23dv49zhf8nhvb0`)        | `subscription.updated`                                            | `subscription-updated-upgrade-01.json`                                          |
| 6   | Billing cycle change — Subscription A (Pro Host monthly → Pro Host annual $199.00 USD, `pri_01m6jn84ajzmm2ags5vsrzve52`) | `subscription.updated`                                            | `subscription-updated-cycle-change-01.json`                                     |
| 7   | Cancel at period end — Subscription A (Pro Host annual, scheduled cancellation)                                          | `subscription.updated` (`scheduled_change.action = "cancel"`)     | `subscription-cancel-scheduled-01.json`                                         |
| 8   | Resume before period end — Subscription A (clear `scheduled_change`)                                                     | `subscription.updated` (`scheduled_change = null`)                | `subscription-resumed-01.json`                                                  |
| 9   | _(OPTIONAL)_ Renewal payment failure / past due — Subscription A (UNVERIFIED in dashboard docs)                          | `subscription.past_due`                                           | `subscription-past-due-01.json`                                                 |
| 10  | Full or partial refund (Scenario 1 Menu Pass and Scenario 3 Subscription)                                                | `adjustment.created` / `adjustment.updated` (`action = "refund"`) | `adjustment-refund-menu-pass-01.json`, `adjustment-refund-subscription-01.json` |
| 11  | _(OPTIONAL)_ Chargeback / dispute simulation (UNVERIFIED in dashboard docs)                                              | `adjustment.created` (`action = "chargeback"`)                    | `adjustment-chargeback-01.json`                                                 |
| 12  | _(OPTIONAL)_ Cycle change annual to monthly scheduled at period end                                                      | `subscription.updated`                                            | `subscription-updated-cycle-to-monthly-01.json`                                 |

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

- Store scrubbed JSON payloads under `docs/contracts/fixtures/paddle/<event-type>-NN.json`.
- Include `docs/contracts/fixtures/paddle/README.md` mapping each filename to its scenario number, Paddle `event_type`, key fields (`custom_data`, status, amounts), and the date captured.
- Run an automated scrub check (`git grep` for real email domains, `pdl_`, live keys, or non-RFC-5737 IPs) and verify every fixture parses and passes `verifyPaddleWebhookSignature` when signed with the test secret.

## Tasks

- [x] Document the capture procedure, required event matrix, scrubbing rules, and storage path (`docs/contracts/fixtures/paddle/`) in this WP and the owner guide without deploying anything.
- [ ] Owner registers the sandbox notification destination in Paddle pointing at the deployed Spike A endpoint (`https://<project-ref>.supabase.co/functions/v1/payment-webhook/paddle`, subscribing to all events).
- [ ] Owner executes the 8 required lifecycle scenarios (Menu Pass purchase, payment failure, subscription start, plan upgrade, cycle change, cancel at period end, resume, refund) and copies raw JSON payloads from Paddle's Event Log.
- [ ] Antigravity removes personal data and secrets (emails, names, addresses, IPs), keeps IDs consistent, and commits the 10 real fixtures to `docs/contracts/fixtures/paddle/<fixture-name>.json` with a README mapping.
- [ ] Verify each fixture passes P0-WP04 signature verification with a re-signed test secret.

## Exit gate

- [ ] At least 10 scrubbed fixtures committed under `docs/contracts/fixtures/paddle/` (Deferred: deadline is before P2-WP03 deploys the unified payment-webhook function; not needed for P2-WP01, WP02, WP04–WP06)
- [ ] Scrub check (no emails, names, addresses, IPs or secrets) passes

## Manual Lovable actions

- None. The deployed Spike A function (`payment-webhook`, `verify_jwt = false`) already acknowledges webhook deliveries with 200 OK. The owner copies payloads directly from Paddle's Event Log. No Lovable deployment or secret addition is needed.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp05.md
