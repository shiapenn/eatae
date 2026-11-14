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

## Stripe mapping (fixture-verified, `2025-12-15.clover`)

This section specifies the exact mapping between Stripe webhook events (`api_version: "2025-12-15.clover"`, `livemode: false` on Eatae Sandbox) and `NormalizedPaymentEvent`, verified against the 12 captured fixtures and 1 derived renewal fixture in `docs/contracts/fixtures/stripe/`.

### 1. Verified `2025-12-15.clover` Payload Shape Facts

1. **No `invoice` field on `Charge` or `Dispute`:**
   - Following the Stripe Basil/Clover API lineage removal of `charge.invoice`, neither `charge.refunded` (`charge-refunded-menu-pass.json`, `charge-refunded-subscription.json`) nor `charge.dispute.*` (`charge-dispute-created.json`, `charge-dispute-closed-won.json`) carries an `invoice` property on `data.object`.
   - Each carries `data.object.payment_intent` (`pi_...`). For subscription charges (`charge-refunded-subscription.json`, `pi_3UbCmzFuRDRxvkau1tQGnoL1`), linking back to the subscription invoice (`in_1UbCmzFuRDRxvkaueSsylCgT`) requires the injected `StripeInvoicePaymentResolver` (`GET /v1/invoice_payments?payment[type]=payment_intent&payment[payment_intent]=pi_...`).
2. **No top-level `subscription` or `payment_intent` on `Invoice`:**
   - In `invoice.paid` (`invoice-paid-subscription-create.json`) and `invoice.payment_succeeded` (`invoice-payment-succeeded-subscription-create.json`), `data.object.subscription` and `data.object.payment_intent` are absent.
   - The subscription ID is nested at `data.object.parent.subscription_details.subscription` (`"sub_1UbCn1FuRDRxvkauakg67tpj"`), and subscription metadata is nested at `data.object.parent.subscription_details.metadata` and `data.object.lines.data[0].metadata`.
   - Price details on invoice lines are nested at `data.object.lines.data[0].pricing.price_details.price` (`"price_1UXuf9FuRDRxvkauLjVfbNB2"`).
3. **Item-level billing period bounds on `Subscription`:**
   - In `customer.subscription.created`, `customer.subscription.updated`, and `customer.subscription.deleted`, `current_period_start` and `current_period_end` live on `data.object.items.data[0]` (`1794546141` and `1797138141`), not at the top level of `data.object`.
4. **App Checkout Metadata Spellings (snake_case only in this app):**
   - Menu Pass (`create-menu-checkout`): `session.metadata` carries `{ menu_id, menu_title, product_type: "menu_unlock", user_id }` (snake_case).
   - Subscription (`create-checkout`): `session.metadata` and `subscription.metadata` carry `{ billing_cycle, tier, user_id }` (snake_case).
   - `StripePaymentAdapter` accepts both camelCase (`userId`, `menuId`, `billingCycle`) and the app's snake_case (`user_id`, `menu_id`, `billing_cycle`), plus `parent.subscription_details.metadata` and `lines.data[0].metadata` on invoices.

### 2. Reference-Space Rule (`providerPaymentRef`)

- **One-time payments (`mode === "payment"` / Menu Pass):**
  - `checkout.session.completed` stores `providerPaymentRef = session.payment_intent` (`pi_...`).
  - `charge.refunded` and `charge.dispute.*` pass `data.object.payment_intent` (`pi_...`) to `StripeInvoicePaymentResolver.resolveInvoiceIdForPaymentIntent(pi_...)`. For a one-time payment, the resolver returns `null`, and `StripePaymentAdapter` falls back to `payment_intent` (`pi_...`), matching the stored one-time payment row.
- **Subscription payments (`mode === "subscription"`):**
  - `checkout.session.completed` stores `providerPaymentRef = session.invoice` (`in_...`). If `session.invoice` is missing on a subscription checkout session, `StripePaymentAdapter` throws `ValidationError` (surfacing as HTTP 5xx, never falling back to `payment_intent` or `cs_...`).
  - Renewal/update `invoice.paid` (`billing_reason !== "subscription_create"`) stores `providerPaymentRef = invoice.id` (`in_...`).
  - `charge.refunded` and `charge.dispute.*` resolve `data.object.payment_intent` (`pi_...`) through `StripeInvoicePaymentResolver.resolveInvoiceIdForPaymentIntent(pi_...)` -> `in_...`, matching the subscription payment row stored by `checkout.session.completed` or `invoice.paid`. If the resolver throws, `StripePaymentAdapter` propagates `ProviderLookupError` (HTTP 5xx so Stripe retries).

### 3. First-Invoice Rule & Event Mapping Table

- **First-Invoice Rule:** When a new subscription checkout completes, Stripe emits both `checkout.session.completed` (carrying `session.invoice = in_...`) and `invoice.paid` / `invoice.payment_succeeded` with `billing_reason: "subscription_create"`. To prevent duplicate payment rows for the initial billing period, `invoice.paid` with `billing_reason === "subscription_create"` and all `invoice.payment_succeeded` events normalize to `type: "unknown"` (ignored by `0038`). Only `invoice.paid` with `billing_reason !== "subscription_create"` (e.g., `"subscription_cycle"` or `"subscription_update"`) normalizes to `payment.succeeded`.

| Stripe Event Type               | Condition / Filter                                                       | Normalized `type`                             | `providerPaymentRef`                                                                              | Verification Status                                                                   |
| :------------------------------ | :----------------------------------------------------------------------- | :-------------------------------------------- | :------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------ |
| `checkout.session.completed`    | `mode === "payment"`, `payment_status === "paid"`                        | `checkout.completed` (`kind: "menu_pass"`)    | `session.payment_intent` (`pi_...`)                                                               | **VERIFIED** (`checkout-session-completed-menu-pass.json`)                            |
| `checkout.session.completed`    | `mode === "subscription"`, `payment_status === "paid"`                   | `checkout.completed` (`kind: "subscription"`) | `session.invoice` (`in_...`; throws `ValidationError` if missing)                                 | **VERIFIED** (`checkout-session-completed-subscription.json`)                         |
| `invoice.paid`                  | `billing_reason === "subscription_create"`                               | `unknown`                                     | N/A (ignored; initial charge recorded by `checkout.session.completed`)                            | **VERIFIED** (`invoice-paid-subscription-create.json`)                                |
| `invoice.paid`                  | `billing_reason !== "subscription_create"` (e.g. `"subscription_cycle"`) | `payment.succeeded` (`kind: "subscription"`)  | `invoice.id` (`in_...`), `providerSubscriptionId` from `parent.subscription_details.subscription` | **UNVERIFIED (derived fixture only:** `invoice-paid-subscription-cycle-DERIVED.json`) |
| `invoice.payment_succeeded`     | Any                                                                      | `unknown`                                     | N/A (duplicate of `invoice.paid`)                                                                 | **VERIFIED** (`invoice-payment-succeeded-subscription-create.json`)                   |
| `customer.subscription.created` | Any                                                                      | `subscription.created`                        | N/A (`providerSubscriptionId = sub.id`, periods from `items.data[0]`)                             | **VERIFIED** (`customer-subscription-created-active.json`)                            |
| `customer.subscription.updated` | Upgrade / price change                                                   | `subscription.updated`                        | N/A (`providerSubscriptionId = sub.id`, `priceId` & periods from `items.data[0]`)                 | **VERIFIED** (`customer-subscription-updated-upgrade.json`)                           |
| `customer.subscription.updated` | `cancel_at_period_end: true`                                             | `subscription.updated`                        | N/A (`cancelAtPeriodEnd: true`, `status: "active"`)                                               | **VERIFIED** (`customer-subscription-updated-cancel-scheduled.json`)                  |
| `customer.subscription.deleted` | Any                                                                      | `subscription.canceled`                       | N/A (`status: "canceled"`, `endedAt` from `ended_at`/`canceled_at`)                               | **VERIFIED** (`customer-subscription-deleted.json`)                                   |
| `charge.refunded`               | One-time charge (resolver returns `null`)                                | `payment.refunded`                            | `charge.payment_intent` (`pi_...`), `amountCents = charge.amount_refunded`                        | **VERIFIED** (`charge-refunded-menu-pass.json`)                                       |
| `charge.refunded`               | Subscription charge (resolver returns `in_...`)                          | `payment.refunded`                            | Resolved `in_...` via `StripeInvoicePaymentResolver`, `amountCents = charge.amount_refunded`      | **VERIFIED** (`charge-refunded-subscription.json`)                                    |
| `charge.dispute.created`        | Any                                                                      | `payment.disputed`                            | Resolved `in_...` (if subscription) or `dispute.payment_intent` (`pi_...`)                        | **VERIFIED** (`charge-dispute-created.json`)                                          |
| `charge.dispute.closed`         | `status === "won"`                                                       | `payment.dispute_resolved`                    | Resolved `in_...` (if subscription) or `dispute.payment_intent` (`pi_...`)                        | **VERIFIED** (`charge-dispute-closed-won.json`)                                       |
| `charge.dispute.closed`         | `status !== "won"` (e.g. `"lost"`)                                       | `unknown`                                     | N/A (entitlement remains revoked from `charge.dispute.created`)                                   | Unit-tested                                                                           |

### 4. Known Gaps

- **Renewal / update `invoice.paid` (`billing_reason: "subscription_cycle"` / `"subscription_update"`):** **UNVERIFIED (derived fixture only).** In S7, upgrading the subscription in Stripe Dashboard queued proration items to the next billing cycle without issuing an immediate paid invoice. The renewal path is tested against `invoice-paid-subscription-cycle-DERIVED.json`.
- **`customer.subscription.updated` (`status: "past_due"`):** Not triggered during sandbox interactive capture.
- **`checkout.session.expired` / `checkout.session.async_payment_succeeded` / `checkout.session.async_payment_failed`:** Not triggered during interactive card checkout capture.
- **Annual-to-monthly subscription change:** Not separately captured in pass 2.
