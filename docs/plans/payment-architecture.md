# Eatae Payment Architecture: Target Design, Solution and Implementation Plan

Nov 3, 2026 (decision log and pricing updated Nov 4, 2026)

## 1. Executive summary and decisions

Eatae should replace its Stripe-shaped payment code with a provider-neutral core: one entitlement ledger fed by normalized payment events, with each provider reduced to a thin adapter. Because the product has no live users and only cleared test data, breaking schema changes are free now and become expensive after launch. This document is the complete design, plan and handover for that work.

**What we are building**

- A **provider-neutral data model**: `payment_customers`, `billing_subscriptions`, `payments` (one ledger row per charge, order or refund), `entitlements` (what a user may access, independent of who was paid), and `payment_events` (raw inbound webhooks, with dedupe and replay).
- A **capability-based adapter layer** in the edge functions: checkout, webhook verification, subscription management and refunds are separate interfaces, and each provider registers only what it can do.
- A **single unified webhook endpoint** (`payment-webhook`) that verifies, stores, normalizes and fulfills events for any provider.
- A **provider routing layer** driven by database settings: which provider serves which user region, product kind and currency, with a per-provider kill switch. Moving from an individual-operated setup to a company-operated one becomes a configuration change.
- A **billing-profile layer** that holds the seller identity, processor names and legal copy in one place, so the individual-to-company move does not mean editing code, and due diligence has one place to look.

**Decisions this document makes**

| #   | Decision                                                                                                                                          | Why                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| D1  | Entitlements become a first-class table; every access check reads it, never a payment table                                                       | Access logic stops depending on any provider's shape                                                          |
| D2  | Providers are adapters with separate capabilities, not one big interface                                                                          | WeChat Pay and Alipay cannot do recurring billing or a customer portal; one interface would pretend otherwise |
| D3  | Launch with Paddle Billing as Merchant of Record (MoR), with Lemon Squeezy optional (6.1); Stripe stays fully supported but disabled by a setting | An individual seller gets tax, VAT and compliance handled; Stripe returns when a legal entity exists          |
| D4  | One unified webhook endpoint with a raw-event store                                                                                               | Gives idempotency, audit, replay and one registration URL per provider                                        |
| D5  | In-app subscription management (cancel, resume, change plan) calls adapters; the provider's hosted portal is a fallback, not the design           | Paddle and Lemon Squeezy do not have Stripe's portal flows                                                    |
| D6  | One active subscription per user is kept, but it points to a (provider, id) pair and the provider can differ between successive subscriptions     | Matches current product rules while allowing a clean provider switch                                          |
| D7  | All prices live in a provider-neutral catalog table mapping internal plan keys to provider price IDs                                              | Removes the Stripe-only ID regex and the hardcoded USD display                                                |
| D8  | Work is authored in the external IDE and merged through GitHub; migrations and edge function deploys are applied through the Lovable platform     | Platform constraints, described in section 8                                                                  |

**Recommended order of work**: Phase 0 (decisions and accounts), Phase 1 (neutral data model and entitlements), Phase 2 (adapter layer, unified webhook, Stripe re-expressed as an adapter with no loss of capability), Phase 3 (first MoR provider), Phase 4 (legal and billing profile), Phase 5 (hardening and operations), then optional Phase 6 (China). Section 7 has the full plan with exit criteria.

Anyone picking this up should start with the first-week checklist in section 9.6.

## 2. Context, constraints and goals

Eatae is a menu-planning web app that sells two things: a **subscription** (tiers `home_chef` and `pro_host`, billed monthly or annually) and a one-off **Menu Pass** (a lifetime unlock of one saved menu, default price 499 cents in USD, raised from 299 and already live). It is built with React 18, Vite, Tailwind and TypeScript, and its backend is Supabase edge functions (Deno) over Postgres. It currently takes payments only through Stripe, which is paused for short-term compliance reasons while the operator is an individual with no legal entity.

### 2.1 Goals

1. **Launch now as an individual** using a Merchant of Record (Paddle Billing or Lemon Squeezy), which sells to the customer on Eatae's behalf and handles sales tax, VAT and filings.
2. **Keep Stripe fully supported** (checkout, subscriptions, upgrades and downgrades, proration, refunds, disputes, portal) with no loss of capability, switched off by a setting until a company exists.
3. **Move to a legal entity with minimal or zero engineering work**: changing providers or seller identity should be configuration, content and account work.
4. **Add China-market payments later** (WeChat Pay, Alipay) without reworking the core.
5. **Enterprise-grade properties** at small-team cost: idempotent, replayable, auditable, secure, observable, tested, and decoupled from any vendor.
6. **Easy due diligence**: one place that shows who the seller is, which processors are used, what data is held, and how money events are recorded.

### 2.2 Non-goals

- Building a payment processor, a tax engine or a billing engine. Providers do that.
- Supporting several simultaneous subscriptions per user. The product has one subscription per user and this stays.
- Migrating existing customers: there are none.
- Recurring billing through WeChat Pay or Alipay in the first China release (see section 6.4).

### 2.3 Hard constraints

| Constraint                                                                                                                                                         | Consequence for the design                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No live users; only cleared test data                                                                                                                              | Breaking and destructive changes are acceptable now, but the platform's migration runner blocks them (next row), so the plan uses a clean-slate path                |
| The managed database refuses `DROP TABLE`, `DROP COLUMN`, renames, column type changes and non-default `NOT NULL` additions when run through the platform          | Build **new tables beside the old ones**, switch code over, then retire the old tables with a one-time reset or an explicit approval (Phase 1 explains the options) |
| Applying migrations, deploying edge functions, adding secrets and viewing logs are only possible through the Lovable platform; git push alone applies none of them | Every phase has manual platform steps; section 8 gives the exact runbook                                                                                            |
| No direct database connection or Supabase CLI access to the hosted backend                                                                                         | Migrations must be correct before they ship; test them on a local Postgres or Supabase container first                                                              |
| Preview and production share one database                                                                                                                          | Treat every environment as production-like; use test mode keys, sandbox provider accounts and a feature flag for new providers                                      |
| Webhook URLs have the form `https://<project-ref>.supabase.co/functions/v1/<function>` and are stable until the backend moves                                      | Register one unified webhook URL per provider and never rename functions after registration                                                                         |
| Stack is fixed to React and Vite                                                                                                                                   | Provider checkout widgets must be loaded as plain scripts or redirects                                                                                              |
| No Content Security Policy is set today                                                                                                                            | Paddle.js and Lemon.js load without changes; if a CSP is added later it must allow the active providers                                                             |
| Supported UI languages: English and Simplified Chinese                                                                                                             | All new payment UI strings need both languages                                                                                                                      |

### 2.4 Operating assumptions to confirm in Phase 0

- The first provider is Paddle Billing unless Phase 0 finds a blocker (section 6.1 gives the reasons; the architecture works with any combination of providers).
- The seller of record while operating as an individual is the MoR, not Eatae. Eatae's legal copy must say so.
- Customer support remains email-based at the address configured in the site contact settings.

## 3. Current state and gaps

The payment system is well built but married to Stripe: fulfillment is safe and idempotent, yet the payment-facing edge functions call the Stripe SDK directly, and the database carries Stripe column names. This section states exactly what exists so a new engineer does not need to rediscover it.

### 3.1 What exists today

**Edge functions (Deno, in `supabase/functions/`)**

| Function               | Role today                                                                                                                                                                                                                    | `verify_jwt`                                 | Stripe coupling                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| `create-checkout`      | Creates Stripe Checkout sessions for Menu Pass and subscriptions; for existing subscribers also performs upgrades, monthly-to-annual (immediate, `always_invoice` proration) and annual-to-monthly (at renewal, no proration) | false (verifies the bearer token in code)    | Direct SDK use; hardcoded `provider: "stripe"`                   |
| `stripe-webhook`       | Verifies the `stripe-signature` header, normalizes the event, calls `processPaymentEvent()`                                                                                                                                   | false (signature auth)                       | Only function that uses the existing `PaymentProvider` interface |
| `check-subscription`   | Reconciles local state against Stripe live (customer lookup by email, subscription list; 5 s timeout; a lease prevents concurrent recovery), falling back to local rows                                                       | false (optional token; guests get free tier) | Full coupling; email-based customer matching                     |
| `customer-portal`      | Opens Stripe Billing Portal, including cancel and plan-change flows                                                                                                                                                           | default (true)                               | Full coupling to portal flow data                                |
| `resume-subscription`  | Un-cancels a subscription scheduled to end                                                                                                                                                                                    | true                                         | Calls Stripe update directly                                     |
| `verify-menu-purchase` | Confirms a Menu Pass by Stripe session ID                                                                                                                                                                                     | true                                         | Stripe session IDs (`cs_...`)                                    |
| `get-purchase-receipt` | Fetches the Stripe receipt URL on demand                                                                                                                                                                                      | true                                         | Expands Stripe charge                                            |
| `sync-stripe-price`    | Admin: creates or syncs prices in Stripe                                                                                                                                                                                      | admin                                        | Full coupling                                                    |
| `delete-account`       | Blocks deletion while paid time remains; anonymizes subscription rows; keeps purchase rows for accounting                                                                                                                     | true                                         | Does not delete the Stripe customer                              |

Shared code lives in `supabase/functions/_shared/payments/` (18 files, including `fulfillment.ts`, `stripe-adapter.ts`, `subscription-state.ts`, `subscription-refund.ts`, `types.ts`) and `_shared/resolver.ts` (the access resolver).

**Fulfillment core.** `processPaymentEvent(db, event, deps)` takes a `NormalizedWebhookEvent` of type `checkout.completed`, `checkout.failed`, `charge.refunded`, `charge.disputed`, `subscription.updated`, `subscription.deleted` or `unknown`. It writes to `menu_purchases`, `subscriptions`, `subscription_refunds` and `events`, and calls the `record_subscription_start` function. It is idempotent by construction (a unique `provider_session_id`, a one-paid-pass-per-menu unique index, `charge_id` as the refund primary key, a refunded-subscription override) but **not transactional**: a mid-way failure returns HTTP 500 and relies on the provider retrying.

**Database objects.** Tables `subscriptions` (one row per user, `user_id` unique), `subscription_starts`, `subscription_refunds`, `menu_purchases` (has `provider` but no constraint on it); enums `subscription_tier`, `billing_cycle`, `subscription_status`; triggers `prevent_refunded_subscription_regrant`, `end_access_on_refund_insert`, `guard_subscription_refund_write`, `subscription_starts_immutable`, `preserve_menu_pass_refund_facts`, `purchase_refund_retention`; functions `get_stripe_billing_config()`, `record_subscription_start()`, `refund_eligibility_for()`, `delete_refund_records_for()`, `expire_stale_pending_purchases()`, `consume_usage_quota_for()`, `get_effective_limits()`. Three cron jobs run (hourly pending expiry, daily menu purge, weekly export cleanup via `pg_net`).

**Access decisions.** `_shared/resolver.ts` decides content and export access from `menu_purchases.status = 'paid'` and `subscriptions.status IN ('active','trialing')`. Two database functions (`consume_usage_quota_for`, `get_effective_limits`) read `subscriptions` directly, and two frontend hooks read payment data (`useStripeSubscription`, `usePurchasedMenus`).

**Settings.** `app_settings` holds eight Stripe price and product IDs, `offers.subscription.enabled`, `offers.menu_pass.enabled`, `offers.menu_pass.price_cents` and `offers.menu_pass.currency`, edited through an optimistic-locking function `update_setting`. Display prices are code constants in `src/types/subscription.ts` (USD only).

**Business rules to preserve.** Refund window is 30 days from first payment, within the first billing cycle and with zero PDF exports in that cycle (Menu Pass: 30 days and zero exports for that menu). Refunds are manual, by email, executed in the provider dashboard. A refunded or disputed Menu Pass loses full access immediately but the menu stays visible in teaser mode. A refunded subscription can never be re-granted. A pending purchase expires after one hour. A menu deleted after a paid pass keeps its billing record through a title snapshot.

### 3.2 Gaps against the goals

| #   | Gap                                                                                                                                              | Impact                                                              | Addressed in  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ------------- |
| G1  | Most payment functions call the Stripe SDK directly; the `PaymentProvider` interface covers only webhook parsing                                 | A second provider needs rewrites of every function                  | Phase 2       |
| G2  | `subscriptions`, `subscription_starts` and `subscription_refunds` carry `stripe_*` columns and no `provider` column; triggers compare Stripe IDs | Cannot store a non-Stripe subscription                              | Phase 1       |
| G3  | `get_stripe_billing_config()` validates IDs with `^price_...` and `^prod_...` regular expressions and fails closed                               | Paddle (`pri_`, `pro_`) and Lemon Squeezy numeric IDs are rejected  | Phase 1       |
| G4  | No entitlement table; access is inferred from payment rows, and two database functions read `subscriptions` directly                             | Provider changes ripple into access logic and quotas                | Phase 1       |
| G5  | `subscriptions.user_id` is unique with no provider discriminator                                                                                 | Switching provider overwrites or collides with the old subscription | Phase 1       |
| G6  | No raw webhook store, dead-letter queue, replay tool or processed-events table                                                                   | Weak audit trail; no recovery from bugs                             | Phase 2       |
| G7  | Fulfillment is multi-step, not atomic                                                                                                            | Partial states possible on crash                                    | Phase 2       |
| G8  | No provider selection or kill switch; provider is hardcoded                                                                                      | The planned pause and switch cannot be done by configuration        | Phase 2       |
| G9  | Stripe customer is found by matching the user's email; an email change drops the user to free                                                    | Wrong in any provider; breaks silently                              | Phase 1 and 2 |
| G10 | `check-subscription` polls the provider on page visits                                                                                           | Slow, rate-limited, provider-specific                               | Phase 2       |
| G11 | Cancel and plan-change depend on Stripe Portal flow data                                                                                         | Paddle and Lemon Squeezy lack this flow                             | Phase 2 and 3 |
| G12 | Prices and currency are hardcoded as USD in code and in fulfillment fallbacks                                                                    | No multi-currency or China pricing                                  | Phase 1 and 3 |
| G13 | Legal pages and cookie text name Stripe, and a pre-entity governing-law clause is hardcoded in JSON                                              | Wrong copy for an MoR; manual edits at each transition              | Phase 4       |
| G14 | Subscription disputes are not handled (only Menu Pass disputes)                                                                                  | Chargebacks leave access in place                                   | Phase 2       |
| G15 | No admin tools for failed webhooks, stuck purchases, manual grant or revoke, or revenue reporting                                                | Operational blind spots                                             | Phase 5       |
| G16 | Account deletion does not remove the provider customer                                                                                           | Privacy and due-diligence exposure                                  | Phase 5       |
| G17 | About 16 test suites assert Stripe-shaped data                                                                                                   | Must be rewritten as provider-agnostic contract tests               | Phase 2       |

### 3.3 What is already good and must be kept

- Idempotent fulfillment with set-once and immutable ledgers, and the refunded-subscription override (a payment can never resurrect revoked access).
- A pure, provider-independent access resolver with its own unit tests, plus 14 SQL safeguard suites that run against a disposable Postgres.
- Offer toggles in `app_settings`, optimistic-locking settings updates, correlation references on user-facing errors, and a full CI pipeline (quality, three unit-test shards, database safeguards, browser tests, and a gate job).

## 4. Target architecture and principles

The target is a provider-neutral payment core between the app and thin provider adapters, so that the rest of Eatae never learns which provider took the money. Providers become configuration; access becomes a function of an entitlement table.

### 4.1 Design principles

| #   | Principle                                         | What it means in practice                                                                                                                                                                         |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Entitlements decide access, payments do not       | Every access check (resolver, quota functions, frontend hooks) reads `entitlements`. Payment tables are accounting records.                                                                       |
| P2  | Providers are adapters with declared capabilities | An adapter implements only the capabilities it truly has (checkout, webhook, subscription management, refund). Callers ask the registry, which refuses unsupported operations with a typed error. |
| P3  | Normalize at the edge                             | An adapter converts provider payloads into Eatae's normalized events. The core never sees a provider's raw shape; the raw body is stored separately for audit.                                    |
| P4  | Webhooks are truth; polling is repair             | Normal operation reads local state only. A scheduled reconcile job and an admin action repair drift. Page visits never call a provider.                                                           |
| P5  | Idempotent, atomic, replayable                    | Each inbound event is unique on (provider, provider event id). Fulfillment is one database function running in one transaction. Stored raw events can be replayed.                                |
| P6  | Configuration over code                           | Active providers, routing rules, prices, kill switches, seller identity and legal wording live in the database or content files, not in function code.                                            |
| P7  | Fail closed on money, never block reads           | An unverifiable webhook is rejected and grants nothing. Reading local entitlement state never depends on a provider being reachable.                                                              |
| P8  | Own the customer identity                         | Map `user_id` to the provider's customer ID explicitly and store it. Never match customers by email.                                                                                              |
| P9  | Least data                                        | Store provider IDs, amounts, currency, status and timestamps only. No card data, no addresses, no tax numbers, no unredacted payloads in logs.                                                    |
| P10 | One user, one active subscription, many payments  | Keeps today's product rule; the subscription row records which provider owns it.                                                                                                                  |

### 4.2 The layers

A request moves down through four layers, and provider knowledge exists only in the bottom-left box.

&#91;embedded content: layered architecture · 4 layers, providers behind adapters\]

The browser and edge functions talk only to the core; the core reaches providers through adapters and reads and writes neutral tables.

### 4.3 What does not change

- Product rules: tiers, quotas, the 30-day refund rule, Menu Pass semantics (per menu, lifetime, revoked on refund or dispute), the one-hour pending expiry.
- The pure access resolver and its unit tests (its repository changes to read `entitlements`; its decision logic does not).
- Offer toggles (`offers.subscription.enabled`, `offers.menu_pass.enabled`) and optimistic-locking settings updates.
- CI structure, the SQL safeguard suites (adapted), the correlation-reference convention on user-facing errors.

## 5. Detailed design

The design has five parts: the data model, the transactional database functions, the TypeScript adapter interfaces, the runtime flows, and the edge function surface. All names below are proposals; keep the structure, and rename only for consistency with existing conventions.

### 5.1 Data model

All tables live in `public`. Row-level security lets a user read only their own rows on `payments`, `billing_subscriptions`, `entitlements` and `payment_customers`. Writes happen only through service-role code and the `SECURITY DEFINER` functions in 5.2. Public configuration tables (`catalog_prices`, routing) are readable through functions that return only safe columns.

| Table                   | Purpose                                              | Key columns                                                                                                                                                                                                                                                                                                 | Key constraints                                                                                                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `payment_providers`     | Registry and on/off switch per provider              | `provider` (PK, e.g. `paddle`), `enabled`, `mode` (`sandbox` or `live`), `display_name`, `public_config` (jsonb, non-secret)                                                                                                                                                                                | Other tables reference it by foreign key, so adding a provider is an INSERT, not an enum migration                                                                                                                                                                  |
| `payment_routes`        | Which provider serves which sale                     | `priority`, `kind` (`menu_pass`, `subscription` or any), `region` (ISO country, a group such as `CN`, or any), `currency`, `provider`, `enabled`                                                                                                                                                            | First enabled matching rule whose provider is enabled wins; no match means checkout is refused with a clear error                                                                                                                                                   |
| `catalog_prices`        | Internal product to provider price                   | `product_key` (`subscription.home_chef`, `subscription.pro_host`, `menu_pass`), `cycle`, `provider`, `currency`, `amount_cents`, `provider_price_id`, `provider_product_id`, `active`                                                                                                                       | Unique (`provider`, `provider_price_id`); one active row per (`product_key`, `cycle`, `provider`, `currency`); IDs are opaque text with no format check                                                                                                             |
| `payment_customers`     | User to provider customer                            | `user_id`, `provider`, `provider_customer_id`                                                                                                                                                                                                                                                               | Unique (`provider`, `provider_customer_id`) and unique (`user_id`, `provider`)                                                                                                                                                                                      |
| `billing_subscriptions` | Subscription state; history is kept                  | `user_id`, `provider`, `provider_subscription_id`, `provider_customer_id`, `tier`, `billing_cycle`, `status`, `current_period_start`, `current_period_end`, `cancel_at_period_end`, `cancel_at`, `canceled_at`, `first_paid_at`, `first_cycle_end`                                                          | Unique (`provider`, `provider_subscription_id`); partial unique index on `user_id` where status is `active`, `trialing` or `past_due` (one live subscription per user); `first_*` columns are set once (trigger)                                                    |
| `payments`              | Money ledger: one row per checkout attempt or charge | `user_id`, `provider`, `kind`, `provider_session_id`, `provider_payment_ref`, `provider_subscription_id`, `menu_id`, `menu_title_snapshot`, `status`, `amount_cents`, `currency`, `tax_cents`, `refunded_amount_cents`, `refund_id`, `refund_reason`, `receipt_url`, `created_at`, `paid_at`, `refunded_at` | Unique (`provider`, `provider_session_id`); unique (`provider`, `provider_payment_ref`) where not null; one paid pass per menu (partial unique index); amounts are not negative; paid and refunded rows cannot be hard-deleted (existing retention trigger, ported) |
| `entitlements`          | What a user may access, independent of payment       | `user_id`, `type` (`menu_pass` or `subscription`), `menu_id`, `tier`, `status` (`active`, `ended`, `revoked`), `starts_at`, `ends_at`, `revoked_at`, `revoked_reason`, `source` (`payment`, `subscription`, `admin`), `payment_id`, `subscription_id`                                                       | One active pass per menu; one active subscription entitlement per user; a row revoked for refund or dispute can never return to `active` (trigger)                                                                                                                  |
| `payment_events`        | Every inbound webhook and its processing state       | `provider`, `provider_event_id`, `received_at`, `raw` (jsonb, purged after retention), `normalized` (jsonb), `status`, `attempts`, `last_error`, `followups` (jsonb), `processed_at`, `correlation_id`                                                                                                      | Unique (`provider`, `provider_event_id`)                                                                                                                                                                                                                            |

**Statuses.** `payments.status`: `pending`, `paid`, `partially_refunded`, `refunded`, `disputed`, `failed`, `expired`. `billing_subscriptions.status`: `active`, `trialing`, `past_due`, `paused`, `canceled`, `expired`. `payment_events.status`: `received`, `processed`, `ignored`, `failed`, `dead` (after the retry limit).

**Provider lifecycle and live mode.** A provider row's enabled and retired flags together give three lifecycle states: `disabled` (no new sales; its webhooks are still processed), `enabled`, or `retired` (webhooks are rejected as well). Every stored event also records `livemode`, whether the provider sent it from its sandbox or from live. The webhook function compares that flag with the provider's configured `mode`; a mismatch is stored as `ignored` and alerted, and is never fulfilled. This matters because the preview and production environments share one database.

**Entitlement rules** (one function, one place):

| Subscription state                      | Entitlement                                                      |
| --------------------------------------- | ---------------------------------------------------------------- |
| `active` or `trialing`                  | Active until `current_period_end`; each renewal event extends it |
| `past_due`                              | Active until `current_period_end`, then ended (today's behavior) |
| `canceled` with `cancel_at_period_end`  | Active until `current_period_end`, then ended                    |
| `paused`, `expired`, immediate cancel   | Ended at once                                                    |
| Any refunded charge on the subscription | Revoked, and the refund override blocks any later re-grant       |
| Dispute opened                          | Revoked; restoring needs an explicit admin action                |

A Menu Pass entitlement is lifetime and per menu. A refund or dispute revokes it. The menu then falls back to teaser mode exactly as today.

**Customer identity.** The checkout passes Eatae's `user_id` to the provider in the provider's custom-data field (Stripe: client reference and metadata; Paddle: custom data; Lemon Squeezy: custom checkout data). Webhooks return it, and the first event stores the `payment_customers` mapping. Later events resolve the user by the stored customer ID. Email is never used for matching, so an email change cannot drop a user to free.

**Retiring the old tables.** The platform's migration runner blocks `DROP` and renames. The new tables are therefore created beside the old ones (`menu_purchases`, `subscriptions`, `subscription_starts`, `subscription_refunds`); code switches over; the old tables are left empty and marked deprecated with a SQL comment, and are removed later through an approved reset (Phase 0 decides which path to use).

### 5.2 Transactional database functions

Fulfillment moves from multi-step TypeScript into Postgres functions that run in one transaction. They are testable by the existing disposable-Postgres suites and cannot leave a half-applied state.

| Function                                                             | Role                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ingest_payment_event(provider, provider_event_id, raw, normalized)` | Inserts the event with `ON CONFLICT DO NOTHING`; returns the row, whether it was new, and its status                                                                                                                                                       |
| `apply_payment_event(event_id)`                                      | Applies the stored normalized event in one transaction under an advisory lock on the payment or subscription key; updates `payments`, `billing_subscriptions` and `entitlements`; writes the `events` analytics row; sets the event status and `followups` |
| `resolve_checkout_route(user_id, kind, region, currency)`            | Returns the chosen provider and catalog price, or a typed error                                                                                                                                                                                            |
| `get_public_catalog()`                                               | Active prices for display, any currency, no provider IDs exposed                                                                                                                                                                                           |
| `get_public_billing_profile()`                                       | Seller identity and processor names for legal pages and receipts                                                                                                                                                                                           |
| `get_effective_limits`, `consume_usage_quota_for`                    | Rewritten to read the subscription entitlement instead of `subscriptions`                                                                                                                                                                                  |
| `refund_eligibility_for`                                             | Rewritten over `payments` and `billing_subscriptions`; same 30-day, first-cycle, zero-export rule                                                                                                                                                          |
| `expire_stale_pending_payments`                                      | Same one-hour expiry, on `payments`                                                                                                                                                                                                                        |
| `retry_failed_payment_events`                                        | Cron every 5 minutes; re-applies `failed` events up to a retry limit, then marks them `dead`                                                                                                                                                               |
| `purge_payment_event_payloads`                                       | Cron daily; nulls `raw` after the retention period and keeps `normalized` and metadata                                                                                                                                                                     |
| `admin_grant_entitlement`, `admin_revoke_entitlement`                | Audited manual support actions; write an `events` row with the admin's user ID                                                                                                                                                                             |
| `delete_payment_records_for(user_id)`                                | Account deletion: anonymizes subscription rows and keeps ledger rows for accounting                                                                                                                                                                        |

**What `apply_payment_event` does for each normalized event**

| Normalized event                    | Effect                                                                                                                                                                                                                                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkout.completed` (Menu Pass)    | Find the pending `payments` row by session or payment ref; if it is refunded or disputed, ignore; otherwise mark paid, fill amount, currency and tax, create the `menu_pass` entitlement. A duplicate delivery is a no-op.                                       |
| `checkout.completed` (subscription) | Mark the checkout payment row paid and store the customer mapping; subscription state arrives in `subscription.*` events                                                                                                                                         |
| `checkout.failed` or expired        | Move `pending` to `failed` or `expired`                                                                                                                                                                                                                          |
| `payment.succeeded` (renewal)       | Insert a `payments` row for the charge; the period extension comes from the `subscription.updated` event                                                                                                                                                         |
| `subscription.created` or `updated` | Upsert `billing_subscriptions`; map the provider price ID to tier and cycle through `catalog_prices`; set `first_paid_at` and `first_cycle_end` once; recompute the entitlement; if any payment on the subscription is refunded, force it ended                  |
| `subscription.canceled`             | Record the cancel; the entitlement ends at the cancel date or period end                                                                                                                                                                                         |
| `payment.refunded`                  | Update refund fields; revoke the entitlement; for subscriptions mark the subscription canceled and add a `cancel_subscription` follow-up. A refund that arrives before its checkout creates a refunded tombstone row, so a late `checkout.completed` is ignored. |
| `payment.disputed`                  | Mark `disputed`; revoke the entitlement (Menu Pass and subscription alike, closing gap G14)                                                                                                                                                                      |
| `payment.dispute_resolved`          | Record only; no automatic restore                                                                                                                                                                                                                                |
| `unknown`                           | Store, mark `ignored`                                                                                                                                                                                                                                            |

**Follow-ups.** Anything that must call a provider after the transaction commits (for example canceling a refunded subscription at the provider) is written to `payment_events.followups` and executed by the webhook function, then retried by the reconcile job if it fails. The money state is never held up by a provider API call.

### 5.3 Adapter interfaces

Capabilities are separate interfaces. An adapter registers only those it can honor, and the registry throws a typed `UnsupportedCapability` error otherwise (a WeChat adapter, for example, has no `subscription`).

```ts
// supabase/functions/_shared/payments/core/types.ts
export type ProviderId = string; // FK to payment_providers.provider
export type CheckoutKind = "menu_pass" | "subscription";
export type Capability = "checkout" | "webhook" | "subscription" | "refund" | "reconcile";

export type Presentation =
  | { type: "redirect"; url: string }
  | { type: "overlay"; token: string; scriptUrl?: string } // Paddle.js, Lemon.js
  | { type: "qr_code"; content: string; expiresAt: string; pollAfterMs: number };

export interface CheckoutRequest {
  paymentId: string; // internal payments.id, sent to the provider as reference/custom data
  userId: string;
  email: string; // prefill only, never used for matching
  kind: CheckoutKind;
  providerPriceId: string; // from catalog_prices
  amountCents: number; // for providers that price one-offs themselves (QR)
  currency: string;
  providerCustomerId?: string;
  menuId?: string;
  locale: "en" | "zh";
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutProvider {
  createCheckout(
    req: CheckoutRequest
  ): Promise<{ providerSessionId: string; presentation: Presentation }>;
}

export interface WebhookProvider {
  // Verify the signature over the RAW body (throw on failure), then normalize. May return several events.
  verifyAndNormalize(rawBody: string, headers: Headers): Promise<NormalizedEvent[]>;
}

export interface SubscriptionProvider {
  cancel(subId: string, mode: "period_end" | "immediately"): Promise<void>;
  resume(subId: string): Promise<void>;
  changePlan(
    subId: string,
    newProviderPriceId: string,
    timing: "now_prorated" | "next_renewal"
  ): Promise<void>;
  managementLinks(
    subId: string,
    customerId: string
  ): Promise<{ updatePaymentUrl?: string; portalUrl?: string; cancelUrl?: string }>;
}

export interface RefundProvider {
  refund(paymentRef: string, amountCents?: number, reason?: string): Promise<{ refundId: string }>;
}

export interface ReconcileProvider {
  getSubscription(subId: string): Promise<NormalizedSubscription | null>;
  getPayment(paymentRef: string): Promise<NormalizedPayment | null>;
}

export interface ProviderAdapter {
  id: ProviderId;
  capabilities: ReadonlySet<Capability>;
  checkout?: CheckoutProvider;
  webhook?: WebhookProvider;
  subscription?: SubscriptionProvider;
  refund?: RefundProvider;
  reconcile?: ReconcileProvider;
}

export type NormalizedEventType =
  | "checkout.completed"
  | "checkout.failed"
  | "payment.succeeded"
  | "payment.refunded"
  | "payment.disputed"
  | "payment.dispute_resolved"
  | "subscription.created"
  | "subscription.updated"
  | "subscription.canceled"
  | "unknown";

export interface NormalizedEvent {
  provider: ProviderId;
  providerEventId: string; // dedupe key
  type: NormalizedEventType;
  occurredAt: string; // ISO 8601
  userId?: string; // from custom data; may be absent on renewals
  providerCustomerId?: string;
  payment?: NormalizedPayment;
  subscription?: NormalizedSubscription;
}

export interface NormalizedPayment {
  providerPaymentRef: string;
  providerSessionId?: string;
  internalPaymentId?: string;
  amountCents: number;
  currency: string;
  taxCents?: number;
  refundedAmountCents?: number;
  refundId?: string;
  reason?: string;
  receiptUrl?: string;
}

export interface NormalizedSubscription {
  providerSubscriptionId: string;
  providerPriceId: string;
  status: "active" | "trialing" | "past_due" | "paused" | "canceled" | "expired";
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd: boolean;
  cancelAt?: string;
  canceledAt?: string;
}
```

The adapters never know Eatae tiers: they return the provider's price ID, and the database maps it to tier and cycle through `catalog_prices`. A `ProviderRegistry` (`register`, `get`, `require(id, capability)`) is filled in one file, `providers/index.ts`. Each adapter lives in its own folder with recorded payload fixtures and runs the shared contract suite described in section 8.

### 5.4 Runtime flows

**Checkout and fulfillment.** The webhook, not the browser return, grants access. The browser only polls its own entitlement state.

&#91;embedded content: sequence · checkout to access, 10 steps\]

Step 7 is the only step that changes access: it stores the event and applies it in one transaction. Steps 9 and 10 are the browser asking its own database state, never the provider.

**Subscription management** is called through `manage-subscription`, which asks the adapter for the operation. The provider-specific wording below is the expected shape; confirm exact parameters against each provider's current API reference during the Phase 3 spike.

| Operation             | Stripe                           | Paddle Billing                       | Lemon Squeezy                            | WeChat Pay, Alipay                    |
| --------------------- | -------------------------------- | ------------------------------------ | ---------------------------------------- | ------------------------------------- |
| Cancel at period end  | Set cancel at period end         | Cancel effective next billing period | Cancel subscription (ends at period end) | Not applicable; one-off only at first |
| Resume                | Clear cancel at period end       | Remove the scheduled change          | Un-cancel                                | Not applicable                        |
| Change plan           | Update item with proration rules | Update items with a proration mode   | Change variant with proration flags      | Not applicable                        |
| Update payment method | Billing Portal link              | Management URL from the subscription | Update-payment URL from the subscription | Not applicable                        |
| Refund                | Dashboard, then webhook          | Dashboard, then webhook              | Dashboard, then webhook                  | Merchant platform, then notification  |

When an operation is unavailable, the UI offers what the provider does give (a hosted management link) or hides the action, driven by the adapter's capabilities exposed through `get-billing-status`.

**Refunds** stay manual by email, as the policy states. The operator checks `refund_eligibility_for`, refunds in the provider's dashboard, and the resulting webhook revokes access. An admin action to call `RefundProvider.refund` can be added later without redesign.

**Reconciliation** replaces per-visit polling. A cron-triggered `payment-reconcile` function (daily, plus on admin request or on a user's "refresh" action, guarded by the existing lease) pulls each live subscription through `ReconcileProvider`, applies the difference through the same `apply_payment_event` path, and retries pending `followups`.

### 5.5 Edge function surface

| New function           | Replaces                                                                         | Auth                                     | Notes                                                                                                                                                                                                                                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create-checkout`      | `create-checkout`                                                                | JWT checked in code                      | Provider-agnostic: calls `resolve_checkout_route`, creates a `pending` payment, calls the adapter, returns a `Presentation` and the internal `paymentId`. Handles Menu Pass and new subscriptions only.                                                                                                                   |
| `payment-webhook`      | `stripe-webhook`                                                                 | Provider signature; `verify_jwt = false` | Path form `/functions/v1/payment-webhook/<provider>`. Reads the raw body, verifies, stores through `ingest_payment_event`, calls `apply_payment_event`, runs follow-ups, returns 200 for duplicates, 500 for retryable failures. Confirm the path form in the Phase 2 spike; the query form `?provider=` is the fallback. |
| `manage-subscription`  | `customer-portal`, `resume-subscription`, plan-change logic in `create-checkout` | JWT                                      | Actions: `cancel`, `resume`, `change_plan`, `links`.                                                                                                                                                                                                                                                                      |
| `get-billing-status`   | `check-subscription`                                                             | Optional JWT (guests get free)           | Reads local state only; capabilities included; optional refresh through the reconcile lease.                                                                                                                                                                                                                              |
| `get-payment-status`   | `verify-menu-purchase`                                                           | JWT                                      | Keyed by internal `paymentId`, not a provider session ID.                                                                                                                                                                                                                                                                 |
| `get-purchase-receipt` | same name                                                                        | JWT; owner check                         | Returns stored `receipt_url`, or fetches it through the adapter and stores it.                                                                                                                                                                                                                                            |
| `sync-catalog`         | `sync-stripe-price`                                                              | Admin                                    | Per provider: creates prices where the API allows it, otherwise validates IDs the operator pasted.                                                                                                                                                                                                                        |
| `payment-reconcile`    | `check-subscription` recovery path                                               | Cron secret or admin                     | See above.                                                                                                                                                                                                                                                                                                                |
| `delete-account`       | same name                                                                        | JWT                                      | Keeps its pre-conditions; additionally asks the adapter to delete the provider customer where supported.                                                                                                                                                                                                                  |

### 5.6 Frontend changes

- Rename `useStripeSubscription` to `useBilling` and `useStripeCheckout` to `useCheckout`. `useCheckout` renders any `Presentation`: redirect, the Paddle or Lemon Squeezy overlay script, or a QR modal.
- `CheckoutReturn` polls `get-payment-status` with the internal `paymentId` (same 2 s interval, 15 attempts), then shows a "still processing, access will unlock automatically" state instead of failing.
- Prices come from `get_public_catalog()` and are formatted per currency with the existing `formatMoney`. Remove the `PLAN_PRICE_CURRENCY = "USD"` constant and the hardcoded `"USD"` fallbacks.
- `usePurchasedMenus` and the billing page read `entitlements` joined to `payments`.
- Rename the `stripe_portal_active` session marker to a neutral name and update the cookie notice.
- Add English and Chinese strings for every new state (QR waiting, provider unavailable, management link, processing).

### 5.7 Security and data protection

| Area                 | Rule                                                                                                                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Webhook authenticity | Verify over the raw body before parsing; constant-time comparison; reject stale timestamps where the provider signs one; never grant access on an unverified request                                                   |
| Secrets              | Platform secrets only, one set per provider and per mode, for example `<PROVIDER>_API_KEY` and `<PROVIDER>_WEBHOOK_SECRET`; sandbox and live values are never mixed; rotation steps are in the runbook                 |
| Authorization        | Webhook and public config functions are the only `verify_jwt = false` payment functions besides the existing guest-friendly status function; admin functions check the admin role in code and in the database function |
| Data minimization    | No card, address or tax-ID storage; raw payloads purged after retention (default 90 days, a setting); logs carry event IDs and correlation references, never emails or payload bodies                                  |
| Row-level security   | Users read their own `payments`, `billing_subscriptions`, `entitlements`, `payment_customers`; nobody but service-role code writes                                                                                     |
| Rate limiting        | Per-user limits on `create-checkout` and `manage-subscription`; webhook endpoint relies on signature checks and returns quickly                                                                                        |
| Privacy              | Account deletion anonymizes subscription rows, deletes the provider customer where supported, and keeps ledger rows for accounting; this is stated in the privacy policy                                               |

## 6. Provider playbooks

Launch on Paddle Billing, keep Stripe supported behind the same interface, treat Lemon Squeezy as optional, and add China-market providers last. The architecture works with any combination; this section records why Paddle is the recommended first adapter and what each provider needs.

### 6.1 Choosing the launch provider (facts as of 3 November 2026)

- **Lemon Squeezy is in transition.** Its CEO wrote in January 2026 that the team had been building Stripe's own Merchant of Record product, Stripe Managed Payments, at the cost of slower support and fewer product updates, and that the goal is to give Lemon Squeezy users an easy migration to it ([Lemon Squeezy, 28 Jan 2026](https://www.lemonsqueezy.com/blog/2026-update)). The site footer now names Link, LLC (formerly Lemon Squeezy LLC) as the seller. Building a new integration on a product its owner is steering users away from risks rework.
- **Paddle Billing** lists pay-as-you-go pricing of 5% plus 50 cents per checkout transaction as Merchant of Record, including tax compliance, fraud protection and buyer support, and asks sellers of products under 10 dollars to contact it for bespoke pricing ([Paddle pricing](https://www.paddle.com/pricing)).
- **Stripe Managed Payments** is Stripe's own Merchant of Record offering. Lemon Squeezy's post says it supports merchants in 35 or more countries, with public sign-up expected. Secondary sources report that it works only with Stripe Checkout and Payment Links, and that subscriptions still need Stripe Billing. Verify these before relying on it.

**Recommendation (decision D3, refined):** build the Paddle adapter first. Build the Lemon Squeezy adapter only if Phase 0 finds a reason to. When a legal entity exists, enable Stripe, with Managed Payments as an optional Stripe adapter setting if you still want a Merchant of Record.

**Fee impact at the current prices.** The new price list below is already live (decision DL2). Fees at 5% plus 50 cents, against the 2.9% plus 30 cents standard Stripe rate (Stripe excludes tax handling, and your own tax liability remains):

**Historical Pricing Comparison (pre-Nov 4, 2026 legacy prices vs target prices):**

| Product           | Historical previous price | Current target price | Paddle fee | Paddle fee as % of price | Net to you | Stripe standard as % of price |
| ----------------- | ------------------------- | -------------------- | ---------- | ------------------------ | ---------- | ----------------------------- |
| Menu Pass         | $2.99                     | $4.99                | $0.75      | 15.0%                    | $4.24      | 8.9%                          |
| Home Chef monthly | $7.99                     | $9.99                | $1.00      | 10.0%                    | $8.99      | 5.9%                          |
| Pro Host monthly  | $16.99                    | $19.99               | $1.50      | 7.5%                     | $18.49     | 4.4%                          |
| Home Chef annual  | $79.00                    | $99.00               | $5.45      | 5.5%                     | $93.55     | 3.2%                          |
| Pro Host annual   | $169.00                   | $199.00              | $10.45     | 5.3%                     | $188.55    | 3.1%                          |

The Menu Pass was the weak spot at $2.99, where the fixed fee took about a fifth of the price (21.7%). The owner has raised it to $4.99, which brings the Paddle fee to 15.0%. It is still under Paddle's 10-dollar threshold, so the standard rate may not apply; confirm Paddle's terms for sub-10-dollar products with Paddle (section 9.4). The catalog design lets a Menu Pass price differ per provider and region without code changes.

### 6.2 Paddle Billing playbook

| Concern             | Approach                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account             | Create a sandbox account and a live account; the sandbox has separate keys, products and webhook secrets. Confirm in Phase 0 that an individual seller can be approved in the operator's country and what documents and website review are required (not verified here).                                                                                                                             |
| Checkout            | Overlay via Paddle.js, opened with the price ID and custom data containing `user_id` and the internal `payment_id`. Presentation type `overlay`. The success path is the webhook; the page return only starts polling.                                                                                                                                                                               |
| Webhook endpoint    | `.../functions/v1/payment-webhook/paddle`, one notification destination per mode, each with its own secret                                                                                                                                                                                                                                                                                           |
| Signature           | Header `Paddle-Signature` in the form `ts=<unix seconds>;h1=<hex>`. The signature is an HMAC-SHA256 over the string `ts:` plus the raw body, keyed with the destination secret ([Hookdeck guide](https://hookdeck.com/webhooks/platforms/how-to-secure-and-verify-paddle-webhooks-with-hookdeck)). Compare in constant time and reject timestamps outside a tolerance (setting, default 30 seconds). |
| Delivery            | Retries on failure; order is not guaranteed, so a `subscription.updated` can arrive before `subscription.created`; use the event's occurrence time and the unique event ID. The same source notes a short response timeout (about five seconds): acknowledge fast and run follow-ups after the response.                                                                                             |
| Events to subscribe | Transaction completed and failed, subscription created, updated, canceled and past due, and the adjustment events that carry refunds and chargebacks (Paddle's model for refunds; confirm names in the spike)                                                                                                                                                                                        |
| IDs and amounts     | Prefixed IDs (`pri_` prices, `pro_` products, `ctm_` customers, `sub_`, `txn_`); amounts arrive as strings in the smallest currency unit, which the adapter converts to integer cents                                                                                                                                                                                                                |
| Management          | Cancel, resume, change plan through the API; payment-method update through the management URL attached to the subscription                                                                                                                                                                                                                                                                           |
| Tax and receipts    | Paddle is the seller and issues receipts; store the receipt URL when provided. Eatae's legal pages must say so (Phase 4).                                                                                                                                                                                                                                                                            |
| Refunds             | Operator refunds in the Paddle dashboard; the adjustment webhook revokes access                                                                                                                                                                                                                                                                                                                      |

### 6.3 Lemon Squeezy (optional adapter)

Expected shape, to confirm against its API reference if chosen: the webhook carries an HMAC-SHA256 hex signature of the raw body in an `X-Signature` header and the event name in `X-Event-Name`; Eatae's `user_id` and `payment_id` travel as custom checkout data and come back in the event metadata; the subscription object carries management URLs for the customer portal and payment-method update. Because of the 6.1 findings, do not build this adapter before Phase 3 completes and Paddle is live.

### 6.4 Stripe (kept, paused by setting)

Stripe loses nothing. The current behavior is re-expressed as the Stripe adapter plus the neutral core, and a parity suite proves it.

| Capability today                                                                                        | In the target design                                                                |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Checkout sessions for Menu Pass and subscriptions                                                       | `CheckoutProvider` returning a `redirect` presentation                              |
| Webhook verification and normalization (all nine mapped event types)                                    | `WebhookProvider`, same mappings plus a subscription dispute mapping                |
| Upgrade and monthly-to-annual immediately with `always_invoice` proration; annual-to-monthly at renewal | `SubscriptionProvider.changePlan` with timing `now_prorated` or `next_renewal`      |
| Billing Portal flows (cancel, update confirm)                                                           | `managementLinks` returns portal URLs; in-app cancel and resume also use the API    |
| Cancel at period end, resume                                                                            | `SubscriptionProvider.cancel` and `resume`                                          |
| Manual refund in dashboard, webhook revokes access                                                      | Unchanged; the neutral ledger records it                                            |
| Price and product sync                                                                                  | `sync-catalog` for Stripe; IDs are validated by provider, not by one global pattern |
| Reconciliation against live Stripe state                                                                | `ReconcileProvider`, run by the reconcile job instead of on page visits             |
| Customer lookup by email                                                                                | Replaced by the stored `payment_customers` mapping (a deliberate improvement)       |

**Pausing and resuming Stripe** is `payment_providers.enabled = false` or `true` plus the routes that point to it. Existing Stripe subscriptions keep working through webhooks even while new checkout is paused; the `enabled` flag gates new sales, while webhook handling stays on unless the provider row is marked `retired`.

### 6.5 China: WeChat Pay and Alipay (Phase 6, optional)

- **Entitlement to sell.** Native WeChat Pay and Alipay merchant accounts need a business entity in China, so this phase depends on the entity plan, not on engineering. First check whether the chosen Merchant of Record already offers these wallets to buyers in China; if it does, China is served by routing alone and no new adapter is needed.
- **Scope.** Menu Pass only. Recurring debit needs enterprise licensing and merchant-run scheduling, so subscriptions are not offered through these adapters in the first release. A product decision on what Chinese users can subscribe to must be made in Phase 0.
- **Presentation.** `qr_code` (WeChat Native returns a code URL to render; Alipay offers a page or QR). The browser polls `get-payment-status` while the QR is shown.
- **Verification.** WeChat Pay v3 signs notifications with RSA-SHA256 and encrypts the resource with AES-256-GCM; Alipay signs with RSA2 (SHA256 with RSA). Platform certificates and public keys are fetched and rotated by the adapter.
- **Acknowledgement.** These providers expect provider-specific success bodies. `WebhookProvider` gains an optional `ack()` that returns the exact response, a backwards-compatible addition.
- **Money.** CNY prices are separate `catalog_prices` rows; the route rule `region = CN` selects them. Refunds go through the merchant platform, and the notification flows through the same normalized `payment.refunded` event.
- **Not covered here.** Hosting, latency and licensing requirements for serving users inside mainland China are a separate workstream.

**Sources** (pages opened for this section; fees and policies change, so recheck before committing): [Lemon Squeezy, 2026 Update](https://www.lemonsqueezy.com/blog/2026-update); [Paddle pricing](https://www.paddle.com/pricing); [Hookdeck, how to verify Paddle webhooks](https://hookdeck.com/webhooks/platforms/how-to-secure-and-verify-paddle-webhooks-with-hookdeck). Stripe's 2.9% plus 30 cents rate is the figure used in the project's own earlier cost comparison.

## 7. Phased implementation plan

The work runs in seven phases, each ending at a gate that must pass before the next starts. Paddle goes live in Phase 3; Phases 0 to 3 are the critical path, Phase 4 overlaps with them, and Phase 6 is optional.

&#91;embedded content: roadmap · 7 phases with exit gates\]

Solid boxes are required; the dashed box is optional. The highlighted phase is the first moment real customers can pay.

### 7.1 Effort and dependencies

Estimates are planning figures in engineer-days for one engineer working with an AI coding assistant, not commitments. They include writing tests. The earlier estimate of two to three days covered only swapping Stripe for another provider; this plan also builds the neutral core, the transition tooling and the operations layer.

| Phase        | Outcome                                                                        | Estimate (days) | Depends on            | Lovable manual steps                                  |
| ------------ | ------------------------------------------------------------------------------ | --------------- | --------------------- | ----------------------------------------------------- |
| 0            | Decisions logged, accounts requested, spikes done, fixtures captured           | 2 to 3          | Nothing               | Read-only questions, secrets for sandbox              |
| 1            | Neutral schema, triggers, functions and their SQL tests, all unused by the app | 4 to 6          | 0                     | Apply migrations                                      |
| 2            | Adapters, unified webhook, cutover; Stripe works exactly as before             | 7 to 10         | 1                     | Cutover migration, deploy functions, secrets, publish |
| 3            | Paddle adapter live with a real test purchase                                  | 4 to 6          | 2 and Paddle approval | Secrets, deploy, publish, register live webhook       |
| 4            | Legal copy and billing profile driven by settings                              | 2 to 3          | 0 (overlaps 2 and 3)  | Publish                                               |
| 5            | Admin tools, alerts, drills, runbooks                                          | 3 to 5          | 3                     | Deploy, publish                                       |
| 6 (optional) | WeChat Pay and Alipay one-off checkout                                         | 8 to 12         | 3, a China entity     | Deploy, secrets, publish                              |

Phases 0 to 5 total about 22 to 33 engineer-days. Paddle's approval time is outside engineering control and is not known here, so start it on day one.

### Phase 0: Decisions, accounts and spikes

**Goal:** remove every unknown that could invalidate later work, and start the slowest external process (provider approval).

Tasks

1. Confirm the decision log (section 9.3). Most decisions are already recorded (launch provider, the new price list, USD only, 90-day retention, email alerts, manual refunds, dispute and past-due handling). Still to settle: the China subscription scope (DL9) and Stripe Managed Payments (DL10), both deferred, and the table retirement path (DL4) and webhook path form (DL5), which Spikes D and A settle.
2. Apply to Paddle (sandbox and live). Prepare what its review will likely look at: public pricing page, refund policy, terms, privacy policy, a working product. Confirm that an individual can be approved and what identity or business documents are needed.
3. Spike A (half a day): confirm a function can be called at `/functions/v1/payment-webhook/<provider>` on the hosted platform and that the handler can read the raw request body. If not, use `?provider=` and update the registration instructions.
4. Spike B: implement HMAC-SHA256 verification with the Web Crypto API in Deno and a constant-time comparison, against the recorded Paddle format.
5. Spike C: complete a Paddle sandbox purchase, a subscription, a cancel, and a refund; save every webhook body as a fixture file in the repository (secrets and personal data removed).
6. Spike D (read-only question to the platform): can deprecated tables be dropped or the schema reset with explicit approval? The answer chooses the retirement path: **additive clean-slate** (leave empty tables with a deprecation comment) or **reset** (drop them once).
7. Spike E: run the project's local test stack (`bun run verify`, `bun run test:db`) on the new engineer's machine to prove the toolchain works.

Exit gate

- [x] Decision log complete and signed off by the owner (shiapenn, 8 Nov 2026; read p0-wp01-owner-signoff-summary.md)
- [x] Paddle sandbox account working; live application submitted (submitted by the owner on 8 Nov 2026, before the Phase 4 drafts, status 'In progress')
- [ ] At least 10 real Paddle sandbox payloads stored as fixtures (Deferred: 0 of at least 10 stored; must exist before P2-WP03 deploys the unified payment-webhook function; not needed for P2-WP01, WP02 or WP04 to WP06)
- [x] Webhook path form confirmed (path or query) (Spike A confirmed path form)
- [x] Local test stack green on a clean checkout (Spike E / P0-WP07 verified)

> [!NOTE]
> **Phase 0 Gate Status:** Phase 0 gate signed by the owner and the architect on 8 Nov 2026 with ONE deferral: Paddle sandbox fixtures (0 of at least 10 stored) must exist before P2-WP03 deploys the unified payment-webhook function; they are not needed for P2-WP01, WP02 or WP04 to WP06 (Stripe re-expression, no Paddle code).

### Phase 1: Neutral data model

**Goal:** create the new schema and its logic beside the old, tested thoroughly, and change nothing the app does today.

Tasks

1. Write migrations for the tables in 5.1: `payment_providers`, `payment_routes`, `catalog_prices`, `payment_customers`, `billing_subscriptions`, `payments`, `entitlements`, `payment_events`. Include foreign keys, partial unique indexes, check constraints and row-level security policies. Port these triggers to the new tables: refunded-subscription regrant guard, refund-facts preservation, purchase retention (no hard delete of paid or refunded rows), set-once subscription start, revoked-entitlement guard.
2. Write the new functions from 5.2 under new names (for example `apply_payment_event`, `resolve_checkout_route`). Do not yet replace `get_effective_limits`, `consume_usage_quota_for` or `refund_eligibility_for`; the replacements ship in the Phase 2 cutover migration so behavior changes once, with the new code.
3. Seed rows: providers (Stripe present but disabled, Paddle present but disabled), routes: priority 10 paddle and priority 20 stripe, both kind any, region any, currency USD, enabled (both providers are disabled), and Paddle catalog prices seeded. No Stripe catalog rows are seeded now; real Stripe test IDs will be populated via sync-catalog during Phase 2.
4. Add SQL safeguard suites in `scripts/db-tests/` for: each event type in the 5.2 matrix; duplicate delivery; refund before checkout; subscription update after refund; two concurrent applications of the same event; one live subscription per user; one paid pass per menu; revoked rows cannot reactivate; row-level security read isolation.
5. Migrations follow the platform rules: additive only, no drops or renames, no non-default `NOT NULL` additions to existing tables.

Exit gate

- [x] All new SQL suites pass locally and in CI against the disposable Postgres
- [x] Migrations applied on the hosted backend through the platform with the existing app still passing its tests
- [x] The generated TypeScript types for the new tables are committed

> [!NOTE]
> **Phase 1 Gate Status:** Phase 1 gate signed on 2026-11-08 by the owner and architect. Evidence: CI green 8/8 on dd082c5c; hosted apply 35 -> 41 verified; types committed; owner smoke test: Menu Pass and Home Chef checkout both reached the Stripe Checkout sandbox. Deviations recorded below.
>
> **Recorded Gate Deviations:**
>
> 1. The concurrent-apply test is deferred and must pass before the Phase 2 cutover migration is applied (changed from earlier wording "before the first live webhook").
> 2. No Stripe catalog rows seeded in Phase 1 (real Stripe test IDs will be populated via `sync-catalog` during Phase 2).
> 3. Partial-refund semantics locked to "any refund sets status to refunded and revokes entitlement" (granular balance tracking deferred to Phase 2).
> 4. **Closed (14 Nov 2026):** The frozen contract (`p1-wp06-frozen-contract.md`) was validated against the 10 Paddle fixtures (PR #38) and 13 Stripe `2025-12-15.clover` fixtures (PR #46, PR #47, PR #48) and formally frozen with SHA-256 guard enforcement in `scripts/monetization/checkFrozenContracts.ts` (PR #41).

### Phase 2: Adapter layer, unified webhook and Stripe parity (cutover)

**Goal:** every payment path runs through the neutral core, and Stripe behaves exactly as before. This phase is released as one unit.

> [!IMPORTANT]
> **Phase 2 Pricing Consolidation & Safeguard Note:**
> Three separate price sources currently coexist across the codebase:
>
> 1. Hardcoded client tier config constants (`TIER_CONFIGS` in `src/types/subscription.ts`).
> 2. `app_settings` rows (`subscription.*.*_price_cents`, Stripe price IDs, and `offers.menu_pass.price_cents`).
> 3. Database `catalog_prices` table (introduced in Phase 1 neutral tables, read via `get_public_catalog()`).
>
> Phase 2 must consolidate these so that `catalog_prices` becomes the **single source of truth** for all display and checkout pricing.
>
> - **CI Guards:** Add (a) a CI guard that fails on hardcoded price literals in `src/` and `supabase/functions/` outside test/fixture files, and (b) a drift check between `catalog_prices` and `app_settings` while both coexist.
> - **Admin "Offers & Prices" Screen Restriction:** Saving a subscription price in the Admin "Offers & Prices" screen triggers the legacy `sync-stripe-price` edge function with the Stripe test key, creating a new Stripe price. The owner must **not** use the "Offers & Prices" admin screen until the catalog switch is complete.
> - **Stripe Catalog Rows:** Do not invent or hand-author Stripe catalog rows; real Stripe test IDs will be populated via `sync-catalog` during Phase 2.
>
> **Phase 2 Open Items & Go-Live Checklist:**
>
> 1. **Partial-refund semantics:** Lock behavior where any partial refund sets `payments.status` to `refunded`, records partial `refunded_amount_cents`, and revokes the entitlement; design granular partial-refund semantics and balance tracking in Phase 2.
> 2. **Concurrency test:** Concurrency test (`apply_payment_event` advisory lock / multi-connection race) must pass before the Phase 2 cutover migration is applied.
> 3. **Admin audit event:** Admin actions are recorded through `entitlements.admin_actor` and `admin_reason`; only the structured audit event (`emit_menu_event` allowlist) is deferred to Phase 2.
> 4. **Subscription lifecycle mappings:** Period-end ending, paused, and expired state mappings in adapter core.
> 5. **Deno check in CI:** Add dedicated `deno check` for edge function entrypoints to CI.
> 6. **Deployed edge functions sync:** Deployed edge-function code for `create-checkout`, `stripe-webhook` and `purchase-management-runtime` differs from the repo in import and type lines only (Lovable does not deploy on sync).
> 7. **Missing amount handling:** The 15 baseline price literals include silent amount fallbacks `?? 499` in legacy payment paths (`fulfillment.ts:239` and `288`, `stripe-adapter.ts:46`, `check-subscription:207`, `verify-menu-purchase:176` and `232`, `create-checkout:185`). Rule: adapters and handlers must raise a typed error when an amount is missing; never default to a price.
> 8. **CI runner and action deprecations:** GitHub runner label migration (`ubuntu-latest` -> Ubuntu 26) and the Node 20 deprecation warning for `actions/cache`; decide before they break CI; no action now.
> 9. **Stripe Customer Portal configuration (`features[subscription_update][products]`):** The Stripe Customer Portal configuration must list the Eatae catalog products and prices (`prod_UWA3t7dfBdeAFk` Home Chef: `price_1UXuf9FuRDRxvkauLjVfbNB2` monthly, `price_1UXufiFuRDRxvkauPW0eBfbT` annual; `prod_UWA4cFTeDYuKxm` Pro Host: `price_1UXugQFuRDRxvkauOcTBKX0T` monthly, `price_1UXugdFuRDRxvkaufeRxhglk` annual) under `"Customers can switch plans"` (dashboard label `UNVERIFIED`), in the sandbox now (owner configuring sandbox) and mirrored in live before Stripe go-live.
> 10. **Sandbox data cleanup before go-live:** Sandbox Stripe and Paddle data (`livemode: false` rows in `payment_events`, `payments`, `billing_subscriptions`, `payment_customers`, and sandbox-granted rows in `entitlements` which has no `livemode` column, plus legacy sandbox rows in `menu_purchases`, `subscriptions`, `subscription_starts`, `subscription_refunds`) must be cleared or excluded before real money flows.
> 11. **Stripe unified webhook destination configuration:** The Stripe destination for the unified webhook (`/functions/v1/payment-webhook/stripe-sandbox` and live `/functions/v1/payment-webhook/stripe`) must be created with explicit API version **`2025-12-15.clover`** and the **12 events** used by the capture destination: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_succeeded`, `charge.refunded`, `charge.dispute.created`, and `charge.dispute.closed`.
> 12. **Same-tier billing-cycle switch on `/pricing` (P2-WP06):** `src/pages/Pricing.tsx:102-105` currently returns early when `tierId === currentTier`, blocking an active subscriber from switching Monthly ↔ Annual within the same tier; fix in P2-WP06 by checking `tierId === currentTier && billingCycle === subscription?.billingCycle`.
> 13. **Stripe Customer Portal configuration (go-live checklist):** Stripe's `flow_data.type = "subscription_update_confirm"` requires the Customer Portal configuration (`features[subscription_update][products]`) to explicitly list the Eatae subscription products and prices (`home_chef` and `pro_host`, monthly and annual); configure in sandbox and mirror to live before enabling Stripe.

Tasks

1. Create `_shared/payments/core/` with the types from 5.3, the registry, the provider router (reads `payment_providers`, `payment_routes`, `catalog_prices`), typed errors and correlation IDs.
2. Build the Stripe adapter from the existing code: webhook mapping (plus a subscription dispute mapping), checkout creation, upgrade and downgrade with the same proration rules, cancel, resume, portal links, receipts, reconcile. Remove email-based customer lookup in favor of `payment_customers`.
3. Build `payment-webhook` (raw body, verify, `ingest_payment_event`, `apply_payment_event`, acknowledge quickly, run follow-ups after the response).
4. Rewrite the edge functions listed in 5.5. Keep the old function files until the new ones pass, then delete them in the same pull request that completes the cutover.
5. Write the cutover migration: replace `get_effective_limits`, `consume_usage_quota_for`, `refund_eligibility_for` and the expiry function to use the new tables; schedule the retry and purge cron jobs; mark the old tables deprecated with comments.
6. Switch the access resolver repository and frontend reads to `entitlements`. Rename hooks, add `useCheckout` with all presentation types, move prices to `get_public_catalog()`, update `CheckoutReturn` to use the internal payment ID, add the new English and Chinese strings.
7. Tests: write the shared adapter contract suite (section 8.3); convert the roughly 16 Stripe-shaped suites into Stripe adapter fixture tests; keep the business-outcome suites unchanged.
8. Register the new unified webhook URL in Stripe test mode. Live Stripe stays paused.

Exit gate (Stripe parity)

- [ ] The full scenario matrix in 8.4 passes in Stripe test mode: Menu Pass purchase, refund and dispute; subscription purchase, renewal, upgrade, monthly-to-annual, annual-to-monthly, cancel, resume, past due, refund, dispute
- [ ] Replaying every stored event produces identical database state
- [ ] No code path imports the Stripe SDK outside the Stripe adapter folder (enforced by a CI guard script)
- [ ] `bun run verify`, database suites and edge function tests are green in CI

### Phase 3: Paddle live

**Goal:** real customers can pay through Paddle.

Tasks

1. Build the Paddle adapter to the 6.2 playbook with fixtures from Phase 0.
2. Implement `sync-catalog` for Paddle: operators paste or create the product and price IDs (at the new price list in 6.1), and the function validates them against the Paddle API and fills `catalog_prices`.
3. Add the Paddle.js overlay loader to `useCheckout` and the Paddle management links to the billing page.
4. In sandbox, run the full scenario matrix from 8.4 against Paddle, including failed renewal, cancel and resume, plan change, refund and chargeback where the sandbox can simulate it.
5. Go-live steps: set the Paddle provider `mode` to `live`; add live secrets (API key, webhook secret, client token) through the platform; register the live webhook URL; enable the Paddle route and disable the Stripe route; make one real small purchase and refund it from the Paddle dashboard; confirm the entitlement is granted, then revoked.

Exit gate

- [ ] Paddle sandbox matrix green
- [ ] One real purchase and one real refund observed end to end in production
- [ ] Legal pages already name the correct seller (Phase 4 gate met)
- [ ] Rollback verified: turning the Paddle route off and the offer toggles off stops new sales without touching existing entitlements

### Phase 4: Legal copy and billing profile

**Goal:** seller identity, processors and governing-law text come from settings, so the individual-to-company change needs no code. It can start during Phase 2 and must finish before Phase 3 goes live.

Tasks

1. Add `app_settings` keys: `billing.seller_mode` (`merchant_of_record` or `direct`), `billing.seller_name`, `billing.support_email`, `billing.entity_status` (`individual` or `company`), `billing.entity_legal_name`, `billing.entity_jurisdiction`, `billing.processors` (list). Expose public values through `get_public_billing_profile()`.
2. Convert the legal JSON content (terms, privacy, refund, cookies; English and Chinese) to templates with placeholders for processor names and the seller. Replace hardcoded Stripe sentences. Keep the existing dated-version convention: ship a new dated version and keep the old ones.
3. Move the interim governing-law clause behind `billing.entity_status`, so it disappears or changes when the status becomes `company`.
4. Rename the `stripe_portal_active` session marker and update the cookie notice.
5. Have the content reviewed by a qualified lawyer before launch. This plan is engineering guidance, not legal advice.

Exit gate

- [ ] No provider name appears as literal text in legal or marketing content
- [ ] Changing the profile settings changes the rendered pages in both languages without a deploy of code
- [ ] Lawyer review recorded in the decision log

### Phase 5: Hardening and operations

**Goal:** the system can be run by one person and examined by a stranger.

Tasks

1. Admin pages: list and filter `payment_events` by status, replay one event, mark one dead; list stuck pending payments; manual grant and revoke (audited); CSV export of the `payments` ledger for accounting.
2. Alerts: any `dead` event, a spike in signature failures, reconcile drift above zero, and webhook silence longer than a set period during business days. Choose the delivery channel in Phase 0 (email or a chat webhook).
3. Drills, each recorded in a runbook: rotate a webhook secret; replay a day of events into a scratch database; recover from a bad deploy; revoke a fraudulent entitlement; delete an account with an active Paddle customer.
4. Security review against 5.7, including row-level security tests, webhook fuzzing and a replay-attack test.
5. Write the runbooks listed in 8.6.

Exit gate

- [ ] Every drill completed once with notes
- [ ] Alert test events received by the operator
- [ ] Due-diligence pack (section 9.2) assembled

### Phase 6 (optional): China payments

**Goal:** Chinese users can buy the Menu Pass with WeChat Pay or Alipay.

Tasks and conditions follow 6.5. Build only after Phase 3 is live and a China-capable merchant account exists. Implement the two adapters with `checkout` and `webhook` (and optional `refund`) capabilities, the QR modal, CNY catalog rows, a `CN` route, the optional `ack()` hook, certificate fetching and rotation, and sandbox tests.

Exit gate

- [ ] Sandbox purchase, notification, refund and replay pass for both wallets
- [ ] Subscription offers are hidden or substituted for the `CN` route according to the Phase 0 product decision

## 8. Delivery workflow, testing, operations and risks

Code is written in an external IDE and merged through GitHub, but the hosted backend is managed by the Lovable platform, so three kinds of change need a manual platform step. The platform facts below were reported by the platform itself at the time of writing; confirm them with one harmless test in Phase 0 before relying on them.

### 8.1 Where each task happens

| Task                                                                    | Where                                    | Notes                                                                                                                                                    |
| ----------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edit frontend and edge function code, write migration files, edit tests | External IDE, then GitHub                | Work on a feature branch and open a pull request; the platform tracks one synced branch only                                                             |
| Pull merged code into the platform                                      | Automatic on push to the synced branch   | If both sides diverge, the platform writes its work to a `lovable-sync` branch and the external commit wins; merge `lovable-sync` through a pull request |
| Apply a SQL migration                                                   | Platform (chat prompt or database UI)    | Pushing a `.sql` file applies nothing. The generated types file is regenerated afterwards; pull it back                                                  |
| Deploy an edge function                                                 | Platform (chat prompt)                   | Pushing code deploys nothing. No command-line deploy is possible for this backend                                                                        |
| Per-function settings (`verify_jwt`, and so on)                         | `supabase/config.toml` in the repository | Takes effect on the next deploy of that function; never change `project_id`                                                                              |
| Add or rotate secrets                                                   | Platform settings, Secrets               | Values never appear in chat or the repository                                                                                                            |
| View logs and database data, run one-off SQL                            | Platform UI                              | No direct database connection and no separate database dashboard                                                                                         |
| Publish the frontend                                                    | Platform Publish                         | Preview and production share one database                                                                                                                |
| Register webhook URLs                                                   | Provider dashboards                      | URL form `https://<project-ref>.supabase.co/functions/v1/<function>`; stable until the backend moves to a new project                                    |
| Run tests                                                               | Local machine and GitHub Actions         | `bun run verify`, `bun run test:db`, `bun run test:browser`, `deno test supabase/functions/`                                                             |

**Files not to edit by hand:** `src/integrations/supabase/client.ts`, `src/integrations/supabase/previewAuthStorage.ts`, `.env`, the `.lovable/` folder. The `types.ts` file may be edited locally to compile, but the platform overwrites it whenever a migration runs.

**Migration rules enforced by the platform:** no `DROP TABLE`, `DROP COLUMN`, renames, column type changes, or `NOT NULL` additions without a default. Every migration in this plan is additive for that reason. Migrations are written in both the `supabase/migrations/` folder and, where the project's journal requires it, `drizzle/migrations/`; follow whatever convention the last merged migration used.

### 8.2 Standard change runbooks

**Delivery workflow (Auto-merge with guardrails):**
Create a PR -> wait for all CI checks green -> merge automatically (squash) -> confirm `main` is green -> provide exact Lovable prompt and instructions.

_Guardrails:_

1. Merge only if every required check passes, including `ci-gate`. If any check fails, fix on the branch; do not merge, do not retry blindly more than twice, then report.
2. Before merging, check that the changed files match the WP's scope. If a PR touches files outside it (unexpected migration, secret, workflow change, generated files), stop and ask the owner.
3. Never include secrets, live keys or unredacted payloads.
4. Merging never counts as deploying. After any merge that contains a migration, edge function, `config.toml` change or frontend change, give the exact Lovable prompt and wait. Do not mark the WP done until the owner confirms Lovable's result.
5. **Single writer for docs:** Antigravity (via PR) owns `docs/`, `roadmap.md`, `docs/INDEX.md`, `docs-data/registry.json` and the WPs. Lovable must not author or commit docs and must never revert, restore or commit code. Lovable only pulls `main`, applies migrations, deploys named functions, adds secrets and publishes.
6. **Post-merge tree check:** After every merge, verify expected files on `origin/main` with `git ls-tree` and report it. CI green is not enough.
7. **Sync-branch / revert stop rule:** Branch deletion is the owner's decision. If a `lovable-sync*` branch appears again, or a `"Reverted to commit..."` commit shows up on `main`, stop immediately and tell the owner.
8. **Two-writer coordination (`main` has two writers):** Lovable build mode commits directly to `main` without a PR or CI. When the owner says `"Lovable build action starting"`, merge nothing until the owner says `"done"`. After each Lovable action: run `git fetch`, list the new commits and files, compare them with what the action should touch, and check the CI status of the new `main` HEAD. If an unexpected file changed, or CI is red, stop and tell the owner.
9. **No data in migration files (Spike D / P0-WP06):** Migration files contain DDL, functions, triggers, RLS and grants only. Seeds for new tables live in `supabase/seeds/` (applied via Lovable's `run_sql` tool on hosted and explicitly in `scripts/db-tests/run.sh`, ignored by `checkMigrationNames.ts` and `replay.sh`). Changes to rows in existing tables (`app_settings`) are done by the Owner in the Admin UI (`update_setting`, authenticated admin context) or another verified route (`run_sql`). See `docs/plans/migration-conventions.md`.

**A. Code-only change**

1. Branch, change code, run `bun run verify`, push, open a pull request.
2. Merge after the `ci-gate` check passes; the platform pulls the branch.
3. If edge functions changed, ask the platform in chat to deploy each named function. Manual.
4. If the frontend changed, press Publish. Manual.

**B. Change with a migration**

1. Write the migration; run `bun run test:db` locally against a disposable database.
2. Pull request, `ci-gate`, merge.
3. Ask the platform to apply the named migration file. Manual. Confirm it succeeded.
4. Pull the regenerated types file back into the repository.
5. Deploy any dependent edge functions, then Publish. Manual. The order is always: migration, then functions, then frontend.

**C. New edge function with a new secret**

1. Add the secret in platform settings first. Manual.
2. Write the function and its `config.toml` entry; run `deno test`; merge.
3. Ask the platform to deploy the function. Manual.
4. Register the function URL in the provider's dashboard. Manual.
5. Send a provider test event; confirm it appears in `payment_events`.

**D. Rollback.** Code: revert on GitHub, then redeploy functions and Publish. Data: write a new forward migration, because destructive downgrades are blocked; keep an explicit "down" script in the pull request description for the owner to run through the platform. Commerce: switch off the offer toggles or the provider route first; this stops new sales within one request and does not touch existing entitlements.

### 8.3 Testing strategy

| Layer                  | What it proves                                                                                                                                                                                                                                                                | Tooling                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Pure unit              | Access resolver decisions, subscription state mapping, price and currency formatting                                                                                                                                                                                          | Existing unit test runner                                 |
| Adapter fixtures       | Recorded provider payloads map to the expected normalized events, for every event type seen in the sandbox                                                                                                                                                                    | Unit tests with fixture files per provider                |
| Adapter contract suite | Every adapter satisfies the same rules: stable dedupe key, integer cents, currency present, `user_id` extracted from custom data, unknown events map to `unknown`, a tampered body is rejected, a stale timestamp is rejected, unsupported capabilities throw the typed error | One shared suite run once per adapter                     |
| SQL safeguards         | `apply_payment_event` and the triggers behave correctly, including duplicates, ordering, concurrency, refund override and row-level security                                                                                                                                  | Existing `scripts/db-tests` against a disposable Postgres |
| Edge function tests    | Request validation, authorization, error shapes, correlation references                                                                                                                                                                                                       | `deno test`                                               |
| Browser tests          | Each `Presentation` type renders; processing, success and failure states; billing page per capability set                                                                                                                                                                     | Existing Playwright suite                                 |
| Scenario matrix        | End-to-end behavior per provider in sandbox (8.4)                                                                                                                                                                                                                             | Scripted where possible, checklist otherwise              |
| Replay test            | Re-applying every stored event on an empty database reproduces the same state                                                                                                                                                                                                 | One script, run in CI nightly and before releases         |
| CI guards              | No provider SDK import outside its adapter folder; no provider names in the core folder or in migrations' function bodies; migrations are additive; types file is current                                                                                                     | Small guard scripts alongside the existing ones           |

Existing business-outcome tests (resolver, UI states, database safeguards) are kept and re-pointed at the new tables. The roughly 16 suites that assert Stripe shapes become Stripe adapter tests and are not reused for other providers.

### 8.4 Scenario matrix

Run every row for Stripe at the Phase 2 gate and for Paddle at the Phase 3 gate. The expected result is provider-independent.

| #   | Scenario                                                                           | Expected result                                                                                |
| --- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | Menu Pass purchase completes                                                       | Payment `paid`; pass entitlement active; full recipe access                                    |
| 2   | Same event delivered twice                                                         | No change; second delivery acknowledged                                                        |
| 3   | Refund event arrives before the checkout event                                     | Payment stays refunded; later checkout event ignored                                           |
| 4   | Menu Pass refunded                                                                 | Entitlement revoked; menu in teaser mode                                                       |
| 5   | Menu Pass disputed                                                                 | Entitlement revoked; no automatic restore                                                      |
| 6   | Subscription purchase                                                              | Subscription active; entitlement active until period end                                       |
| 7   | Renewal                                                                            | New payment row; period end extended                                                           |
| 8   | Upgrade to a higher tier                                                           | Applied immediately with the provider's proration; entitlement tier changes                    |
| 9   | Monthly to annual                                                                  | Applied immediately; new period end                                                            |
| 10  | Annual to monthly                                                                  | Applied at the next renewal; no change now                                                     |
| 11  | Cancel at period end                                                               | Access continues until period end, then ends                                                   |
| 12  | Resume before period end                                                           | Cancellation cleared; access continues                                                         |
| 13  | Renewal fails (past due)                                                           | Access until period end, then ended                                                            |
| 14  | Subscription refunded                                                              | Entitlement revoked; later subscription updates cannot re-grant                                |
| 15  | Subscription disputed                                                              | Entitlement revoked; no automatic restore                                                      |
| 16  | User changes email, then pays or manages billing                                   | Still resolved by stored customer mapping                                                      |
| 17  | Webhook with a bad signature or a stale timestamp                                  | Rejected; no row created                                                                       |
| 18  | Provider API unreachable during a follow-up                                        | Event stays processed; follow-up retried by the reconcile job                                  |
| 19  | Simulated failure inside `apply_payment_event`                                     | No partial state; retry succeeds                                                               |
| 20  | Account deletion with live paid time                                               | Blocked with a clear message; after the period, anonymized and ledger kept                     |
| 21  | Provider disabled                                                                  | New checkout refused with a clear error; existing entitlements and webhook handling unaffected |
| 22  | User with a live subscription starts a second subscription checkout (any provider) | Refused; the app directs the user to change plan                                               |
| 23  | Sandbox event arrives while the provider is in live mode (or the reverse)          | Ignored and alerted; never fulfilled                                                           |

### 8.5 Operations

- **Signals.** Event counts by status, oldest unprocessed event, signature failures per hour, dead events, reconcile drift, payments stuck in `pending` beyond expiry, webhook silence during business days.
- **Retries.** Failed events are retried every five minutes up to a retry limit (setting, default 10), then marked `dead` and alerted. A dead event is fixed by code or data repair and replayed from the admin page.
- **Provider outage.** Checkout shows a clear message; existing access is unaffected because it reads local state; webhooks that were missed are recovered by the provider's retries and by the daily reconcile.
- **Retention.** Raw payloads are cleared after the retention setting (default 90 days). Ledger rows follow the accounting retention period, which the operator should confirm with an accountant. Entitlement history is kept.
- **Backups and exit.** Use the platform's data export monthly during the first quarter and keep one verified restore drill. The repository holds every migration and function, so the backend can be rebuilt on a separate Supabase project; doing so changes the webhook URLs, which must then be re-registered with every provider.
- **Secrets.** One set per provider and mode; rotate on a schedule and after any suspected exposure, following the runbook.

### 8.6 Runbooks to write in Phase 5

1. Go live with a provider, and pause or switch a provider
2. Rotate a webhook secret or API key
3. Replay one event or a time range
4. Handle a dead event
5. Provider outage or delayed webhooks
6. Refund and chargeback handling
7. Manual grant and revoke of access
8. Backup, export and restore drill
9. Account deletion with an active subscription
10. The individual-to-company transition (section 9.1)

### 8.7 Risk register

| #   | Risk                                                                                                                    | Mitigation                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | The chosen Merchant of Record declines or delays an individual seller                                                   | Apply on day one; keep offers disabled until approved; the adapter layer allows another Merchant of Record; Stripe (with Managed Payments if available) once an entity exists |
| R2  | Menu Pass margin is thin under Merchant of Record fees (about 15% at the new 4.99 dollars, down from about 22% at 2.99) | Price already raised to 4.99 (DL2); confirm Paddle's sub-10-dollar terms; per-provider catalog prices need no code change                                                     |
| R3  | A provider changes direction (Lemon Squeezy is the current example)                                                     | Adapters are thin; no provider is a hard dependency; launch provider chosen for stability                                                                                     |
| R4  | The platform blocks a needed migration or deploy step                                                                   | All migrations additive; reset path asked in Phase 0; full local replay of migrations on a disposable database                                                                |
| R5  | Path-based webhook routing is unsupported                                                                               | Query-parameter fallback decided in Spike A                                                                                                                                   |
| R6  | Backend lock-in: no direct database access or command-line deploys                                                      | Everything lives in the repository; exit path in 8.5; keep this plan's runbooks current                                                                                       |
| R7  | Preview and production share one database, so sandbox activity can pollute production                                   | Record `livemode` on every event; ignore and alert on any mismatch with the provider's configured mode (scenario 23); never point a sandbox webhook at an unguarded endpoint  |
| R8  | Webhook timeouts (reported near five seconds for Paddle)                                                                | Acknowledge quickly; run provider calls after the response; keep `apply_payment_event` fast and indexed                                                                       |
| R9  | Concurrent events for one subscription corrupt state                                                                    | Advisory lock inside the apply function; concurrency test in Phase 1                                                                                                          |
| R10 | Personal data in raw payloads                                                                                           | Retention purge, least-data rule, privacy policy wording                                                                                                                      |
| R11 | Legal copy misstates who the seller is                                                                                  | Profile-driven templates; lawyer review; Phase 4 gate before go-live                                                                                                          |
| R12 | China scope pulls effort into the critical path                                                                         | Separate optional phase; needs an entity first                                                                                                                                |
| R13 | Estimates are optimistic                                                                                                | Gates, not dates; re-estimate after Phase 1 when the real pace is known                                                                                                       |

## 9. Entity transition, due diligence, decisions and handover

The move from an individual seller to a company is configuration, content and account work, with no code change, provided Phases 1 to 4 are complete. This section holds that runbook, the due-diligence pack, the decision log, the open questions, a glossary and a first-week checklist. Nothing here is legal, tax or accounting advice; have a qualified professional review the legal and tax steps.

### 9.1 Individual-to-company transition

There are two paths, and they can be combined because each subscription remembers its own provider.

**Path A: stay on the Merchant of Record.** The provider remains the seller of record, so customer-facing legal copy barely changes.

**Path B: add Stripe as a direct processor (or Stripe with Managed Payments).** The company becomes the seller of record unless Managed Payments is used, so tax registration and filing become the company's job. Existing Merchant of Record subscriptions keep running through that provider's webhooks until they end; new subscribers are routed to Stripe. Moving existing subscribers between providers is a separate, provider-assisted migration and is not required.

| Step                                                                                                                                                               | Engineering needed                      | Owner             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ----------------- |
| Form the entity; open a business bank account; obtain tax IDs                                                                                                      | None                                    | Owner, accountant |
| Update the provider account to the entity (Path A), or open a Stripe account for the entity (Path B)                                                               | None                                    | Owner             |
| Add live keys and the webhook secret in platform settings; register the webhook URL                                                                                | None (manual platform steps from 8.2 C) | Owner             |
| Sync the catalog for the new provider with the `sync-catalog` admin tool                                                                                           | None                                    | Owner             |
| Configure the Stripe Customer Portal (`features[subscription_update][products]`) with all Eatae subscription products and prices (mirroring sandbox configuration) | None (provider dashboard)               | Owner             |
| Update the billing profile settings: `billing.entity_status` to `company`, entity name and jurisdiction, `billing.seller_mode` if it changed, `billing.processors` | None (settings)                         | Owner             |
| Publish new dated versions of the legal pages (governing law, seller, processors)                                                                                  | Content only (templates from Phase 4)   | Owner, lawyer     |
| Set the Stripe provider to `live` and enable its route; Path B: disable or narrow the Merchant of Record route                                                     | None (settings)                         | Owner             |
| Make one real small purchase and refund it; confirm entitlement granted then revoked                                                                               | None                                    | Owner             |
| Update accounting: payout reports, tax filings, receipts or invoices                                                                                               | None                                    | Accountant        |

### 9.2 Due-diligence pack

Phase 5 assembles these artifacts. The table says where each answer lives so a reviewer is never sent hunting.

| Question a reviewer asks                                | Where the answer lives                                                                       |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Who is the seller, and who collects and remits tax?     | Billing profile settings, legal pages generated from them, the provider's merchant agreement |
| Which processors receive personal data, and which data? | Privacy policy (generated from the profile); data inventory below                            |
| How is access granted and revoked?                      | `entitlements` design (5.1), `apply_payment_event` event matrix (5.2), scenario matrix (8.4) |
| Can every money event be audited and replayed?          | `payment_events` and `payments` tables, replay test and runbook                              |
| How are secrets managed and rotated?                    | Platform secrets only; rotation runbook                                                      |
| What are the refund and chargeback rules and handling?  | Refund page; `refund_eligibility_for`; scenarios 4, 5, 14, 15                                |
| What financial reporting exists?                        | Ledger CSV export; provider dashboards                                                       |
| How are retention and deletion handled?                 | Retention settings; account deletion flow; scenario 20                                       |
| What is the test coverage?                              | CI pipeline, adapter contract suite, scenario matrix results                                 |
| What happens if a provider fails or leaves?             | Adapter layer, provider kill switch, outage runbook, exit path (8.5)                         |
| What is the vendor lock-in?                             | The repository holds all migrations and functions; adapters are replaceable                  |

**Data inventory.** Eatae stores: user ID; provider name and provider IDs (customer, subscription, payment, session); amounts, currency and tax amount where the provider supplies it; status and timestamps; receipt URL; raw webhook bodies for the retention period. Eatae does not store card data, billing addresses or tax IDs. The provider collects and holds email, payment details and billing information as seller or processor.

### 9.3 Decision log

Status shows the owner's choice and date. On 4 Nov 2026 the owner adopted the decisions recorded below, closing DL1, DL2, DL4, DL9 and DL13. DL5 closed on 5 Nov 2026 after Spike A passed, and DL10 remains open until entity formation.

| #    | Decision                                            | Options                                                                                                          | Recommendation                                | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DL1  | Launch provider                                     | Paddle; Lemon Squeezy; another Merchant of Record                                                                | Paddle (6.1)                                  | Closed 4 Nov 2026 (P0-WP01): Paddle. Owner registered as an individual seller; reports review feedback into P0-WP02. Phase 1 does not wait for approval; Phase 3 go-live (P3-WP05) does.                                                                                                                                                                                                                                                                                                                                                       |
| DL2  | Menu Pass price and channel                         | Keep 2.99 through a Merchant of Record; raise to 4.99; negotiate sub-10-dollar terms; sell only via Stripe later | Raise to 4.99 (owner decision; see 6.1)       | Closed 4 Nov 2026 (P0-WP01): 4.99 USD. Price lives only in `catalog_prices` and `offers.menu_pass.price_cents`; never hardcoded in code. Paddle sub-10-dollar terms deferred until after build.                                                                                                                                                                                                                                                                                                                                                |
| DL3  | Launch currencies                                   | USD only; several currencies                                                                                     | USD only first; catalog is ready for more     | Closed 4 Nov 2026: USD only first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| DL4  | Retiring old tables                                 | Additive clean-slate; one-time reset                                                                             | Additive unless Spike D confirms a safe reset | Closed 4 Nov 2026 (P0-WP01) & Spike D recorded 5 Nov 2026 (P0-WP06): Additive clean-slate is final (drop/reset & `cron.unschedule` in migration `unverified`; `update_setting` in migration `no` due to `has_role('admin')` requiring `auth.uid()`; data in migrations `no`). No data in migrations; new-table seeds in `supabase/seeds/` via `run_sql`; existing `app_settings` updates via Admin UI (`update_setting`); cutover migration replaces `expire_stale_pending_purchases()` with no-op + optional `cron.unschedule` via `run_sql`. |
| DL5  | Webhook path form                                   | Path segment; query parameter                                                                                    | Path if Spike A passes                        | Closed 5 Nov 2026 (P0-WP03): path form confirmed; query form is the fallback                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| DL6  | Raw payload retention                               | 30, 90 or 365 days                                                                                               | 90 days                                       | Closed 4 Nov 2026: 90 days                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| DL7  | Alert channel                                       | Email; chat webhook                                                                                              | Email                                         | Closed 4 Nov 2026: email                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| DL8  | Refund handling                                     | Manual by email (today); admin button                                                                            | Keep manual; add button later                 | Closed 4 Nov 2026: manual by email; admin button later                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| DL9  | Subscriptions for users in China                    | Hide; one-off period pass; provider with recurring debit                                                         | Decide before Phase 6                         | Closed 4 Nov 2026 (P0-WP01): Menu Pass only through WeChat Pay/Alipay (Phase 6, optional). Separate CNY catalog row; subscription UI hidden for CN route.                                                                                                                                                                                                                                                                                                                                                                                      |
| DL10 | Use Stripe Managed Payments after the entity exists | Yes; direct Stripe                                                                                               | Decide at entity formation                    | Open: deferred, decide at entity formation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| DL11 | Dispute handling                                    | Revoke at once, restore by admin (this plan); keep access until resolved                                         | Revoke at once                                | Closed 4 Nov 2026: revoke at once, restore by admin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| DL12 | Past-due grace                                      | Until period end (today); fixed number of days                                                                   | Until period end                              | Closed 4 Nov 2026: until period end                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| DL13 | Stripe test-mode guardrails                         | Strip credentials; keep sandbox with strict CI/webhook isolation                                                 | Keep sandbox credentials with guards          | Closed 4 Nov 2026 (P0-WP01): Keep sandbox credentials; Stripe route disabled for live. Default CI uses fixtures; nightly/manual job uses test-mode keys. Never register test webhook on hosted endpoint after Paddle go-live. `livemode` mismatch guard permanent.                                                                                                                                                                                                                                                                             |

### 9.4 Open questions and unverified items

- Whether the chosen Merchant of Record approves an individual seller in the operator's country, what it needs, and how long it takes. Not verified.
- Paddle's terms for products under 10 dollars (the Menu Pass, now $4.99). Its pricing page says to contact sales; the actual terms are unknown.
- The exact Paddle event names for refunds and chargebacks, and the API parameters for plan changes, cancel and resume. The mapping in 6.2 and 5.4 is the expected shape; confirm in the Phase 0 and Phase 3 spikes.
- Whether the platform allows a schema reset or dropping deprecated tables, and whether path-style function URLs work (Spikes D and A).
- Stripe Managed Payments: availability in the operator's country and its technical limits, as reported by secondary sources only.
- Accounting and tax retention periods, and the individual's own tax duties on payouts. Ask an accountant.
- Native WeChat Pay and Alipay onboarding requirements for a company outside mainland China.
- GitHub Actions runner label migration (`ubuntu-latest` -> Ubuntu 26) and the Node 20 deprecation warning for `actions/cache`; decide before they break CI; no action now.

### 9.5 Glossary

| Term                           | Meaning                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Merchant of Record (MoR)       | A company that legally sells to the customer on Eatae's behalf and handles tax, fraud and disputes (Paddle, Lemon Squeezy, Stripe Managed Payments) |
| Payment service provider (PSP) | A processor that moves money while the seller stays legally responsible for tax (standard Stripe)                                                   |
| Adapter                        | The code that translates one provider's API and webhooks to Eatae's neutral interfaces                                                              |
| Normalized event               | Eatae's own description of something that happened (for example `payment.refunded`), independent of provider                                        |
| Entitlement                    | A record that a user may access something, with a start, an end and a reason                                                                        |
| Ledger                         | The `payments` table: the permanent money record                                                                                                    |
| Follow-up                      | A provider call that must happen after a transaction commits, retried until it succeeds                                                             |
| Tombstone row                  | A refunded payment row created when a refund arrives before its checkout, so the late checkout is ignored                                           |
| Gate                           | The exit criteria that must all pass before the next phase starts                                                                                   |
| Cutover migration              | The Phase 2 migration that switches existing functions to the new tables                                                                            |

### 9.6 First-week checklist for whoever picks this up

- [ ] Read sections 1, 4 and 7, then skim 5.1 and 5.2
- [ ] Set up the local toolchain and run `bun run verify` and `bun run test:db` on a clean checkout
- [ ] Get access to the repository, the Lovable project and the provider dashboards
- [ ] Apply for the Paddle sandbox and live accounts (Phase 0, task 2)
- [ ] Capture Paddle sandbox payloads as fixtures (Spike C)
- [ ] Ask the platform the two read-only questions: schema reset and path-style function URLs (Spikes D and A)
- [ ] Review the decision log (9.3) with the owner; DL9 and DL10 stay open, DL4 and DL5 depend on the spikes
- [ ] Start Phase 1 on a feature branch only after the Phase 0 gate is signed
