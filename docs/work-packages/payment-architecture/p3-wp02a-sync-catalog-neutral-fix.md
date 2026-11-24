# P3-WP02a — sync-catalog neutral fix (Stripe path)

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP01c · **Estimate:** 0.5 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Align `sync-catalog` (`handler.ts`, `index.ts`), `OffersAndPricesTab.tsx`, and disposable-Postgres DB tests to the neutral `catalog_prices` schema (`product_key`, `cycle`, `UNIQUE (provider, livemode, provider_price_id)`) with active-row swap, shipping before anything Paddle.

## Tasks

- [ ] Update `sync-catalog` input schema to `product_key`, `cycle`, `currency`, `amount_cents`, `provider_price_id`, `provider_product_id`, `active`.
- [ ] Align `sync-catalog/index.ts` upsert to `onConflict: "provider,livemode,provider_price_id"` with active-row swap.
- [ ] Update `OffersAndPricesTab.tsx` with required `provider_price_id` input and keep existing `reason` handling.
- [ ] Add disposable-Postgres test in `scripts/db-tests/`.

## Exit gate

- [ ] Deno unit tests, Vitest UI tests, and disposable-Postgres DB test green in CI
- [ ] No SQL migration required
