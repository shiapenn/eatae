# Payment adapter contract

Status: **FROZEN v1 (PAYMENT_CONTRACT_VERSION = 1)**

Frozen Core Checksums:

- `supabase/functions/_shared/payments/core/contract.ts`: `6aabcfb3415493cdcd446f53f45c8806e8d7e519078c01113947c97860eb369e`
- `supabase/functions/_shared/payments/core/types.ts`: `5ab733db4c2d1d12a7e2c54edc750f9c782fe37c75757dc542b977d20b2b5d56`

Enforced in CI by `bun run check:guards` (`scripts/monetization/checkFrozenContracts.ts`).

## Names

- `PaymentAdapter` — the interface every provider adapter implements.
- `NormalizedPaymentEvent` — the provider-independent event every webhook maps to.
- `PAYMENT_CONTRACT_VERSION` — integer constant, starts at `1`.

Source of truth: `supabase/functions/_shared/payments/core/contract.ts`.

## Capabilities

`checkout`, `webhook`, `refund`, `manage`, `reconcile`. An adapter declares the subset it supports; calling an unsupported capability throws a typed error. An optional `ack()` hook is reserved for Phase 6 wallets (WeChat Pay, Alipay) that require a provider-specific acknowledgement body.

## NormalizedPaymentEvent fields

Type (union including `unknown`), provider, dedupe key, `livemode`, `user_id`, provider IDs (customer, subscription, payment, session), amount in integer cents, ISO currency, occurred-at timestamp.

## Change rules (Governance)

1. Any modification to a frozen contract file requires:
   - Incrementing the numeric constant `PAYMENT_CONTRACT_VERSION` in `contract.ts` (e.g. `1` → `2`).
   - Recording an entry in `docs/work-packages/payment-architecture/p0-wp01-decision-log.md` detailing justification and scope.
   - Explicit Product Owner sign-off before unfreezing.
2. The contract is strictly additive-only for non-breaking changes; breaking renames or deletions require a version bump.
3. Every adapter must pass the shared contract suite before any sandbox testing.

## Fixtures

Scrubbed provider payloads live in `docs/contracts/fixtures/<provider>/` (personal data and secrets removed).

## Adapter mapping rules (PROVISIONAL until the P1-WP06 freeze)

Adapter authors (for both Stripe re-expression and Paddle) must follow these database-aligned mapping invariants derived directly from `drizzle/migrations/0038_payment_core_functions.sql` and `0036_payment_neutral_tables.sql`:

### 1. Refund Semantics (`payment.refunded`)

- **Amount Field:** In `apply_payment_event` (`0038` lines 404 and 421), the SQL sets `refunded_amount_cents = COALESCE(v_amount_cents, amount_cents)`. `v_amount_cents` is extracted from `payment.amountCents` (`0038:172`), **NOT** from `payment.refundedAmountCents`.
- **Rule:** On `payment.refunded`, `payment.amountCents` MUST carry the refunded amount (must be integer > 0). `refundedAmountCents` is informational only and cannot be used alone.
- **Worked Partial-Refund Example:**
  - Original charge: Menu Pass for $4.99 (`amountCents: 499`).
  - Partial refund of $2.00: The adapter maps the refund event with `payment.amountCents: 200` (and optionally `payment.refundedAmountCents: 200`). When processed, line 404 updates `refunded_amount_cents = 200`.
  - Full refund: The adapter maps with `payment.amountCents: 499`. Line 404 updates `refunded_amount_cents = 499`.
- **Tombstone Refund Insert:** If a refund arrives before checkout (`0038` lines 413–424), line 421 inserts `amount_cents = COALESCE(v_amount_cents, 0)` and `refunded_amount_cents = COALESCE(v_amount_cents, 0)`.

### 2. Separation of Raw Payloads

- `raw` is **never** a property of `NormalizedPaymentEvent`.
- `WebhookCapability.verifyAndNormalize(rawBody: string, headers: Headers)` returns an array of pure normalized events (`Promise<NormalizedPaymentEvent[]>`).
- The edge function caller passes the unparsed raw body separately as `p_raw` when calling `ingest_payment_event(p_provider, p_provider_event_id, p_livemode, p_raw, p_normalized)`. Extraneous properties on the normalized object are stripped via whitelist projection (`projectNormalizedPaymentEvent`).

### 3. Scalar Field Formats

- **Currency:** Strict 3-letter uppercase ISO 4217 code matching `^[A-Z]{3}$` (per `0036:177`). Lowercase strings (e.g. `"usd"`) are rejected without coercion.
- **Cents:** Non-negative integer cents (`amountCents >= 0`, `taxCents >= 0`, per `0036:178–183`). Floats and non-integers are rejected.
- **Timestamps:** `occurredAt`, `currentPeriodStart`, and `currentPeriodEnd` must strictly match ISO 8601 format (`YYYY-MM-DDTHH:mm:ss.sssZ` or with offset) and parse to valid calendar dates.

### 4. Customer Linkage Rules (`userId` vs `providerCustomerId`)

- `checkout.completed`: Requires `userId` or `providerCustomerId`. `0038` lines 253–254 raise `unknown_customer` (`P0002`) if `v_user_id` cannot be resolved.
- `payment.succeeded`: Requires `userId` or `providerCustomerId`. `0038` lines 286–287 raise `unknown_customer` (`P0002`) if `v_user_id` cannot be resolved.
- `subscription.created` and `subscription.updated`: Requires `userId` or `providerCustomerId` **only** when status is `'active'`, `'trialing'`, or `'past_due'`. `0038` line 349 raises `unknown_customer` only when `v_sub_status IN ('active', 'trialing', 'past_due')`. When status is `'canceled'`, `'paused'`, or `'expired'`, customer linkage is optional.

### 5. Subscription Statuses and Period Timestamps

- **Allowed Statuses:** `active`, `trialing`, `past_due`, `paused`, `canceled`, `expired`. (Validated at runtime against `ALLOWED_SUBSCRIPTION_STATUSES`).
- **Period Dates:** `currentPeriodStart` and `currentPeriodEnd` are required only when status is `active`, `trialing`, or `past_due` (needed to write entitlement `starts_at`/`ends_at` at `0038:357`). They are optional when status is `canceled`, `paused`, or `expired` (columns are nullable in `0036:109–110`).
- **Menu ID:** `checkout.completed` with `kind = 'menu_pass'` requires `payment.menuId`. `0038` lines 244 and 267 only grant entitlements `IF v_menu_id IS NOT NULL`; omitting `menuId` would cause silent entitlement omission.

### 6. Handled Event Types (10 Handled + Unknown)

- The 10 explicitly handled event types in `0038` are:
  1. `checkout.completed` (`0038:215`)
  2. `checkout.failed` (`0038:275`)
  3. `checkout.expired` (`0038:275`)
  4. `payment.succeeded` (`0038:284`)
  5. `subscription.created` (`0038:304`)
  6. `subscription.updated` (`0038:304`)
  7. `subscription.canceled` (`0038:370`)
  8. `payment.refunded` (`0038:387`)
  9. `payment.disputed` (`0038:456`)
  10. `payment.dispute_resolved` (`0038:496`)
- `unknown`: Any unhandled event type is mapped to `unknown`. `0038` lines 504–506 set `v_evt.status := 'ignored'`.

### 7. Capabilities and Adapter Interfaces

- Declared capability names: `checkout`, `webhook`, `refund`, `manage`, `reconcile`.
- Capabilities and adapter members must match bidirectionally (`AdapterCapabilityMismatchError`).
- Webhook signature verification and normalization are combined in `WebhookCapability.verifyAndNormalize(rawBody: string, headers: Headers): Promise<NormalizedPaymentEvent[]>`.

## Paddle mapping (draft, fixture-verified)

Derived from the 18 scrubbed captured webhook fixtures under `docs/contracts/fixtures/paddle/` and database invariants in `0038_payment_core_functions.sql` and `0039_payment_operational_functions.sql`:

### 1. Livemode Determination (Plan Risk R7)

- **Source:** Adapter configuration (the environment of its endpoint URL and webhook verification secret).
- **Rule:** Paddle Billing v2 webhook event JSON envelopes contain zero `livemode`, `environment`, or `sandbox` properties. `livemode` is set explicitly during adapter construction. The unified webhook router uses separate endpoints and secrets per environment so sandbox events can never be ingested with `livemode: true`.

### 2. Event Types & Field Sources

| Paddle Event Type                      | Normalized Type         | Field Sources / Mapping Rules                                                                                                                                                                                                                                                                                                                    | Status     |
| -------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| `transaction.completed` (menu_pass)    | `checkout.completed`    | `amountCents` = `data.details.totals.total` (tax-inclusive)<br>`taxCents` = `data.details.totals.tax`<br>`currency` = `data.currency_code`<br>`providerSessionId` = `data.id`<br>`providerPaymentRef` = `data.id`<br>`providerCustomerId` = `data.customer_id`<br>`userId` = `data.custom_data.user_id`<br>`menuId` = `data.custom_data.menu_id` | VERIFIED   |
| `transaction.completed` (subscription) | `checkout.completed`    | Initial subscription checkout (`origin = "subscription_checkout"` or `"web"`).<br>Maps `providerSubscriptionId = data.subscription_id`                                                                                                                                                                                                           | VERIFIED   |
| `transaction.completed` (renewal)      | `payment.succeeded`     | Recurring subscription billing cycle charge (`origin = "subscription_recurring"`). Maps renewal charges to `payment.succeeded`                                                                                                                                                                                                                   | UNVERIFIED |
| `transaction.updated`                  | `unknown`               | State updates prior to completion (e.g. `billed` transition); non-final, maps to `unknown`                                                                                                                                                                                                                                                       | VERIFIED   |
| `transaction.payment_failed`           | `unknown`               | Non-terminal retry state (`status = "ready"`). Maps to `unknown` to allow user retry without prematurely failing local pending payment                                                                                                                                                                                                           | VERIFIED   |
| `subscription.created`                 | `subscription.created`  | Initial subscription provisioning                                                                                                                                                                                                                                                                                                                | VERIFIED   |
| `subscription.activated`               | `subscription.updated`  | State transition to active; maps to `subscription.updated`                                                                                                                                                                                                                                                                                       | VERIFIED   |
| `subscription.updated`                 | `subscription.updated`  | Plan upgrades, seat changes, and billing cycle changes                                                                                                                                                                                                                                                                                           | VERIFIED   |
| `subscription.canceled`                | `subscription.canceled` | Immediate cancellation; maps to `subscription.canceled` with `status = "canceled"`                                                                                                                                                                                                                                                               | VERIFIED   |
| `customer.created`                     | `unknown`               | Standalone customer object creation without checkout context; maps to `unknown`                                                                                                                                                                                                                                                                  | VERIFIED   |

### 3. Adjustment Table by Action and Status

Paddle emits `adjustment.created` and `adjustment.updated` for refunds, chargebacks, and credits:

| Adjustment Action    | Adjustment Status  | Normalized Event Type      | Verification & Behaviour                                                                                                                                                                                                                   |
| -------------------- | ------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `refund`             | `approved`         | `payment.refunded`         | **VERIFIED** (`Scenario 10a/10b`). `amountCents` carries the refunded amount (`data.details.totals.total`). `providerPaymentRef` points to original charge `data.transaction_id`. Revokes entitlement and updates `refunded_amount_cents`. |
| `refund`             | `pending_approval` | `unknown`                  | **VERIFIED** (`adjustment-refund-menu-pass-01.json`). Non-final pending state; ignored until approval.                                                                                                                                     |
| `refund`             | `rejected`         | `unknown`                  | **VERIFIED** (`README` catalog). Terminal rejection; no financial change.                                                                                                                                                                  |
| `chargeback`         | Any                | `payment.disputed`         | **UNVERIFIED** (no capture fixture). Maps to `payment.disputed`.                                                                                                                                                                           |
| `chargeback_warning` | Any                | `payment.disputed`         | **UNVERIFIED** (no capture fixture). Maps to `payment.disputed`.                                                                                                                                                                           |
| `chargeback_reverse` | Any                | `payment.dispute_resolved` | **UNVERIFIED** (no capture fixture). Maps to `payment.dispute_resolved`.                                                                                                                                                                   |
| `credit`             | Any                | `unknown`                  | Store credits / balance credits do not mutate payment ledger state.                                                                                                                                                                        |

### 4. Subscription Status Table

| Paddle Status           | Normalized Status | SQL Entitlement Impact (`0038:355–365`)      | Verification      |
| ----------------------- | ----------------- | -------------------------------------------- | ----------------- |
| `active`                | `active`          | Active entitlement granted / maintained      | **VERIFIED**      |
| `trialing`              | `trialing`        | Active entitlement granted / maintained      | **VERIFIED**      |
| `past_due`              | `past_due`        | Active entitlement maintained (grace period) | **UNVERIFIED**    |
| `paused`                | `paused`          | Entitlement ended (`0038:364`)               | **VERIFIED**      |
| `canceled`              | `canceled`        | Entitlement ended (`0038:364`)               | **VERIFIED**      |
| Unknown / future status | `unknown` event   | No entitlement mutation; never a guess       | Strict validation |

### 5. Tax & Totals

- `amountCents` is mapped from `data.details.totals.total` (tax-inclusive integer cents).
- `taxCents` is mapped from `data.details.totals.tax` (integer cents).
- **Example (`Scenario 3` subscription transaction):**
  - Net subtotal: 999 ($9.99)
  - Tax: 89 ($0.89)
  - Gross total: 1088 ($10.88)
  - Result: `amountCents: 1088`, `taxCents: 89`.

### 6. Partial Refund Semantics & Stale Expiry

- In `0038:404` and `421`, SQL records `refunded_amount_cents = COALESCE(v_amount_cents, amount_cents)`. The column stores the amount of the current refund event, not an accumulated total. Two consecutive partial refunds overwrite each other in `refunded_amount_cents`.
- In `0038:396–398`, any refund (`payment.refunded`) immediately revokes entitlement (`UPDATE public.entitlements SET status = 'ended' WHERE payment_id = v_existing_payment.id`). Under this locked architectural decision, partial refunds terminate access identically to full refunds.
- Abandoned pending checkouts that never complete are swept and expired by `public.expire_stale_pending_payments()` in `drizzle/migrations/0039_payment_operational_functions.sql` lines 137–158 (`WHERE status = 'pending' AND created_at < (now() - interval '1 hour')`).
