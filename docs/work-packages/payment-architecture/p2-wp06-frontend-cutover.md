# P2-WP06 — Frontend cutover

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP05 · **Estimate:** 2 days
- **Status:** done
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

## Evidence

### Scenario Matrix (Stripe Sandbox, Account B)

| #   | Cell                                              | Expected                                                                                                                                                                                                                                                                                                                                                                | Evidence                                                                                                                                                                                        |
| --- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Records UI check                                  | Billing shows Subscription records; Purchased Menus shows Purchase records                                                                                                                                                                                                                                                                                              | **PASS** (Sitting 1)                                                                                                                                                                            |
| 11  | Focus reload & `/pricing` live refresh            | Single debounced background refetch on tab focus; no loading state or skeleton flash; `/pricing` and Billing refresh each other                                                                                                                                                                                                                                         | **PASS** (verified live on Window 4 & Window 5: `/pricing` and Billing refresh each other and after a Dashboard cancel)                                                                         |
| 12  | Cancel via portal updates Billing without refresh | Portal cancel polls 30s with `"Updating your subscription..."` and shows `Cancellation scheduled` + `Resume` without hard refresh                                                                                                                                                                                                                                       | **PASS** (verified live on Window 4)                                                                                                                                                            |
| 14  | Seven `/checkout/return` pages (full UUIDs)       | `d463878a-c2f5-40ed-af60-2fcfef0e50e7` (paid sub), `443b0ed5-9314-4362-8284-52933ef90c8a` (paid Menu Pass), `b251dc0b-12f5-4a25-893f-d785d04b0e0b` (refunded), `105a481a-90be-4687-8708-4182d474d88a` (refunded), `8d5d9ca7-4848-434e-874c-e392dbc3ce8c` (disputed), `69e726c5-2a66-4444-a4b5-97ed48f3c068` (expired), `7a1aac4c-8b1e-4839-ad6a-07a309b8e505` (expired) | **PASS** (verified live on Window 5: paid sub, paid Menu Pass, refunded x2 `"Payment refunded"`, disputed `"Payment under review"`, expired x2 `"We couldn't confirm your payment"` with Retry) |
