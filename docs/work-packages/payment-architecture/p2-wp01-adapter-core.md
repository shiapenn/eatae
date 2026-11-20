# P2-WP01 — Adapter core, contract suite and CI guards

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P1-WP05 (DB foundation seeded) · **Estimate:** 2 days
- **Status:** done
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Build the provider-neutral core and author the shared adapter contract suite and CI guards.

Contract names are fixed: `PaymentAdapter` and `NormalizedPaymentEvent`, exported with `PAYMENT_CONTRACT_VERSION` (see P1-WP06 and docs/contracts/payment-adapter.md). The contract written here (`contract.ts` v1 in PR 2) is provisional until the P1-WP06 freeze.

## Tasks

- [ ] `_shared/payments/core/`: registry, router (reads providers, routes, catalog), typed errors, correlation IDs.
- [ ] Adapter contract suite (run once per adapter): stable dedupe key, integer cents, currency present, `user_id` from custom data, unknown events map to `unknown`, tampered body rejected, stale timestamp rejected, unsupported capability throws typed error, `livemode` set.
- [ ] CI guards: no provider SDK import outside its adapter folder; no provider names in the core folder or in migration function bodies; migrations additive-only; types file current; no price literals in `src/` and `supabase/functions/` (excluding tests and fixtures); drift check between `catalog_prices` and `app_settings` while both coexist; no references to legacy tables outside `supabase/migrations/`, `drizzle/` and the isolation SQL test.
- [ ] Admin restriction note: saving a subscription price in Admin "Offers & Prices" invokes `sync-stripe-price` with the test key; the owner must not use this screen until `catalog_prices` cutover is complete. Real Stripe test IDs arrive via `sync-catalog` in Phase 2.
- [ ] Open items: (a) partial refund semantics (lock behavior where any partial refund sets `payments.status` to `refunded`, records partial `refunded_amount_cents`, and revokes the entitlement; design granular partial-refund semantics and balance tracking in Phase 2); (b) concurrent apply test (multi-connection advisory lock test verifying two concurrent applications of the same event `apply_payment_event`) must pass before the Phase 2 cutover migration is applied; (c) Scenario 4 period-end ending (cron reconciliation job to transition past-due subscriptions and entitlements to ended once `current_period_end` passes); (d) Scenario 5 paused/expired event mappings (adapter normalization mapping provider paused/expired states to immediate entitlement termination); (e) Admin support audit log (admin actions are recorded through `entitlements.admin_actor` and `admin_reason`; only the structured audit event via `emit_menu_event` allowlist is deferred to Phase 2); (f) add `deno check` for edge function entrypoints to CI; (g) deployed edge-function code for `create-checkout`, `stripe-webhook` and `purchase-management-runtime` differs from the repo in import and type lines only (Lovable does not deploy on sync).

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

## Evidence

- Stripe boundary guard (`src/__tests__/stripeBoundaryGuard.test.ts`): zero `api.stripe.com` or Stripe SDK imports outside `supabase/functions/_shared/payments/stripe/` (PR #68 `872bf3e5` empties `LEGACY_PR68_ALLOWLIST` to `0` files).
- Provider boundary guard PASS: `0` Stripe allowlisted, `0` Paddle allowlisted.
