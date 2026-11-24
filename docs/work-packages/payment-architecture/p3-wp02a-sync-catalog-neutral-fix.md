# P3-WP02a — sync-catalog neutral fix (Stripe path)

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP01c · **Estimate:** 0.5 days
- **Status:** merged, not deployed (`P3-WP02a2` merged at `fca4a55c`)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Align `sync-catalog` (`handler.ts`, `index.ts`), `OffersAndPricesTab.tsx`, and disposable-Postgres DB tests to the neutral `catalog_prices` schema (`product_key`, `cycle`, `UNIQUE (provider, livemode, provider_price_id)`) with active-row swap, shipping before anything Paddle.

## Tasks

- [x] Update `sync-catalog` input schema to `product_key`, `cycle`, `currency`, `amount_cents`, `provider_price_id`, `provider_product_id`, `active`.
- [x] Align `sync-catalog/index.ts` upsert to `onConflict: "provider,livemode,provider_price_id"` with active-row swap.
- [x] Update `OffersAndPricesTab.tsx` with required `provider_price_id` input and keep existing `reason` handling.
- [x] Add disposable-Postgres test in `scripts/db-tests/`.

## Exit gate

- [x] Deno unit tests, Vitest UI tests, and disposable-Postgres DB test green in CI
- [x] No SQL migration required

## Evidence

- Merged in PR #96 (`17962b6d`, pre-merge head `98a1a445` CI `45330919587` 8/8; `main` CI `45341908899` 8/8).
- Deployed state (2026-11-24): `sync-catalog` is NOT deployed; deployment is blocked on PL3 (`P3-WP02a2`: admin `catalog_prices` list action and `OffersAndPricesTab` read/refetch wiring).
