# P2-WP01 — Adapter core, contract suite and CI guards

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P1-WP05, P1-WP06 · **Estimate:** 2 days
- **Status:** todo
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Build the provider-neutral core and author the shared adapter contract suite and CI guards.

Contract names are fixed: `PaymentAdapter` and `NormalizedPaymentEvent`, exported with `PAYMENT_CONTRACT_VERSION` (see P1-WP06 and docs/contracts/payment-adapter.md).

## Tasks

- [ ] `_shared/payments/core/`: registry, router (reads providers, routes, catalog), typed errors, correlation IDs.
- [ ] Adapter contract suite (run once per adapter): stable dedupe key, integer cents, currency present, `user_id` from custom data, unknown events map to `unknown`, tampered body rejected, stale timestamp rejected, unsupported capability throws typed error, `livemode` set.
- [ ] CI guards: no provider SDK import outside its adapter folder; no provider names in the core folder or in migration function bodies; migrations additive-only; types file current; no price literals in `src/` and `supabase/functions/` (excluding tests and fixtures); drift check between `catalog_prices` and `app_settings` while both coexist; no references to legacy tables outside `supabase/migrations/`, `drizzle/` and the isolation SQL test.
- [ ] Admin restriction note: saving a subscription price in Admin "Offers & Prices" invokes `sync-stripe-price` with the test key; the owner must not use this screen until `catalog_prices` cutover is complete. Real Stripe test IDs arrive via `sync-catalog` in Phase 2.
- [ ] Open items: (a) partial refund semantics (decide in Phase 2 whether partial refunds transition `payments.status` to `partially_refunded` or remain `refunded` with partial `refunded_amount_cents`, and corresponding entitlement impact); (b) concurrent apply test (multi-connection advisory lock test verifying two concurrent applications of the same event) must pass before the first live webhook; (c) Scenario 4 period-end ending (cron reconciliation job to transition past-due subscriptions and entitlements to ended once `current_period_end` passes); (d) Scenario 5 paused/expired event mappings (adapter normalization mapping provider paused/expired states to immediate entitlement termination); (e) Admin support audit log (dedicated audit mechanism for `admin_grant_entitlement` and `admin_revoke_entitlement` capturing admin `auth.uid()`, because migration 0001 `emit_menu_event` event_type allowlist is immutable).

## Exit gate

- [ ] Core unit tests pass
- [ ] Contract suite exists and is wired to run per registered adapter
- [ ] All six CI guards run in default CI and fail on a seeded violation

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp01.md
