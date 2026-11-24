# P3-WP02c — Paddle create-checkout capability

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02b · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Implement Paddle transaction creation in `PaddlePaymentAdapter.checkout` with `custom_data` (`user_id`, `payment_id`, plus `menu_id` for Menu Pass) and customer reuse from `payment_customers`.

## Tasks

- [ ] Implement `PaddleApiClient.createTransaction` and `PaddlePaymentAdapter.checkout`.
- [ ] Always populate `custom_data` (`user_id`, `payment_id`, and `menu_id` for `menu_pass`) per `ValidationError` Option B go-live gate.
- [ ] Reuse existing `ctm_...` from `payment_customers` when present.

## Exit gate

- [ ] Deno unit tests for Menu Pass and Subscription checkout (with mocked HTTP) pass
- [ ] `custom_data` invariants verified by unit tests
