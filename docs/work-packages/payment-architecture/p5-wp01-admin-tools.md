# P5-WP01 — Admin payment tools

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 5)
- **Phase:** 5 · **Depends on:** P3-WP05 · **Estimate:** 1.5 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Lovable

## Goal

Event list and filter, replay, mark dead; stuck pending payments; audited grant and revoke; payments CSV export.

## Tasks

- [ ] Staged: the full spec is written after Paddle go-live.

## Exit gate

- [ ] Admin-only access tested
- [ ] Replay and grant/revoke audited

## Manual Lovable actions

- Lovable: publish.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p5-wp01.md

## Carried over from Phase 2

- `correlation_id` on `payment_events` is `NULL` (deferred to Phase 5).
- Refund-before-checkout tombstone for a subscription is created with `kind = 'menu_pass'` (Phase 5 data-quality gap).
- `partially_refunded` payment status (Scenario 8.4) and "access ends on partial refund" policy (any `payment.refunded`, including a partial one, currently sets `payments.status = 'refunded'` and revokes access; v1 keeps this behaviour — refund fully in the dashboard; partial refunds also end access; owner may revisit in Phase 5).
- `invoice.payment_succeeded` noise: maps to `unknown` (`ignored`) in `StripePaymentAdapter` so `invoice.paid` is the single invoice-payment source of truth.
- Stripe customer credit balance on plan changes can absorb an invoice total, producing a `$0` (`amount_cents = 0`) paid row (`Plan change`).
- A paid upgrade proration (`c5fa7dac` `8901`, `8de7eb1c` `8902`) is labelled `"Paid"` in Subscription records rather than a dedicated upgrade label.
- `past_due` keeps entitlement active until period end (`0047` includes `'past_due'` in `('active', 'trialing', 'past_due')`): policy decision for Phase 5.
- Test-clock customers have no name, so Checkout asks for customer name.
- Pending checkout rows are expired by cron.
- First-payment receipt gap on test-clock / Dashboard subscriptions (`invoice.paid` `subscription_create` maps to `unknown`; resolved lazily via `retrieveInvoice` in `get-purchase-receipt`, PR #88 `02fd2689`).
- Period-end display after a failed renewal: Stripe advances `current_period_end` on `customer.subscription.updated` even when `status = 'past_due'`, so `billing_subscriptions.current_period_end` shows the next period (e.g. `2027-02-19`) while the `2027-01-19` invoice is retrying.
