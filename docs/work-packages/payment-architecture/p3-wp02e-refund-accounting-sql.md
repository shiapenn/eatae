# P3-WP02e — Refund accounting SQL (migration; owner approval)

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02d · **Estimate:** 0.5 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity (SQL + db-tests), Owner (migration approval), Lovable (apply)

## Goal

Add `payment_refunds` (`UNIQUE (provider, livemode, refund_id)`) and update `apply_payment_event` to support incremental per-adjustment refunds (Paddle) alongside cumulative charge refunds (Stripe) without double-counting `adjustment.created` + `adjustment.updated` duplicates.

> [!NOTE]
> **v1 Partial-Refund Behaviour Decision:** Any `payment.refunded` event (including a partial refund) currently sets `payments.status = 'refunded'` and revokes access. v1 keeps this behaviour: operators refund fully in the provider dashboard, and partial refunds also end access.

## Tasks

- [ ] Additive migration creating `public.payment_refunds` and updating `public.apply_payment_event` (SQL-only; no frozen contract change).
- [ ] Disposable-Postgres db-tests: two partial refunds, created+updated duplicate of one adjustment, refund before payment, full refund, Stripe regression.

## Exit gate

- [ ] Owner approves raw SQL migration diff
- [ ] All disposable-Postgres db-tests green in CI
