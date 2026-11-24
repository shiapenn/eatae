# P3-WP02f — Paddle reconcile capability (go-live gate)

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02e · **Estimate:** 0.5 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Implement `PaddlePaymentAdapter.reconcile` (`getSubscription`, `getPayment`) so `payment-reconcile` can repair drift for Paddle before go-live (required by `ValidationError` Option B go-live gate in `P3-WP05`).

## Tasks

- [ ] Implement `PaddleApiClient.getSubscription` and `PaddleApiClient.getTransaction`.
- [ ] Wire `PaddlePaymentAdapter.reconcile` into `payment-reconcile`.

## Exit gate

- [ ] Deno unit tests for Paddle reconcile (mocked HTTP) pass
