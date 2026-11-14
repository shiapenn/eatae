# P2-WP06 — Frontend cutover

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP05 · **Estimate:** 2 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (publish)

## Goal

Move the app's reads and checkout flow to the neutral layer.

## Tasks

- [ ] Access resolver repository and frontend reads use `entitlements`.
- [ ] Add `useCheckout` with all presentation types; make `catalog_prices` (via `get_public_catalog()`) the single source of truth for display and checkout; deprecate hardcoded `TIER_CONFIGS` price literals and `app_settings` price overrides; remove code fallback price constants and the `299` default.
- [ ] Enforce CI price-literal guard and drift check between `catalog_prices` and `app_settings`.
- [ ] `CheckoutReturn` uses the internal payment ID.
- [ ] Rename the `stripe_portal_active` session marker to a provider-neutral name (for example `billing_portal_active`) and update its readers and tests. Phase 4 must not edit these files in parallel.
- [ ] Fix `src/pages/Pricing.tsx:102-105` early return (`if (tierId === currentTier) return;`) so an active subscriber on `currentTier` can switch billing cycle (Monthly ↔ Annual) within the same tier when `billingCycle !== subscription?.billingCycle`.
- [ ] New EN/ZH strings in locale files only.

## Exit gate

- [ ] Unit and browser tests pass
- [ ] Price-literal guard green; no `299` or other price fallback remains
- [ ] Marker renamed everywhere (guard test)

## Manual Lovable actions

- Lovable: publish in release-train step 3.
- **Phase 2 release train.** P2-WP04, P2-WP05 and P2-WP06 may merge as separate pull requests but are applied in ONE maintenance window, in this order: (1) Lovable applies the cutover migration (P2-WP05); (2) Lovable deploys the functions (P2-WP03, P2-WP04, P2-WP07); (3) Lovable publishes the frontend (P2-WP06). Old function names stay deployed until P2-WP06 is published, so the live app never calls a deleted function. `rollback.sql` (P2-WP05) reverses step 1 with one apply.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp06.md
