# P3-WP02b — Paddle sync-catalog validate-only branch

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02a · **Estimate:** 0.5 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Add `PaddleApiClient.getPrice` and the validate-only Paddle branch in `sync-catalog` (no overwrite of `amount_cents` on mismatch; fail and report).

## Tasks

- [ ] Implement `PaddleApiClient.getPrice(priceId)` (`GET /prices/{price_id}?include=product`).
- [ ] Validate Paddle `pri_...`, `pro_...`, `status === "active"`, `unit_price.amount`, `unit_price.currency_code`, and `billing_cycle.interval` without overwriting on mismatch.
- [ ] Add mocked-HTTP Deno tests.

## Exit gate

- [ ] Mocked-HTTP Deno tests pass
- [ ] No live (`livemode = true`) rows inserted until P3-WP05
