# P3-WP02d — Paddle manage capability

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP03 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Implement Paddle subscription management in `PaddlePaymentAdapter.manage` (cancel, resume, plan change, and customer portal / payment-method update link). Note: owner decision — Paddle refunds are dashboard-only in v1, same as Stripe (self-service `refund` capability is omitted on purpose). Neither Stripe nor Paddle has a self-service refund button in the app; both render backend refund eligibility (`CancellationModal.tsx`) and `<RefundRequestNote />` (email `info@eatae.xyz` with subject `"Refund Request"` plus link to `/legal/refund`, per Refund Policy §5; hardcoded Stripe wording in §5 is replaced in `P4-WP00`/`P4-WP02`).

## Tasks

- [ ] Implement `cancel` (`POST /subscriptions/{id}/cancel`), `resume` (`PATCH /subscriptions/{id}` `{ scheduled_change: null }`), `changePlan` (`PATCH /subscriptions/{id}`), and `managementLinks`.
- [ ] Hide self-service refund UI for Paddle rows.

## Exit gate

- [ ] Deno unit tests for cancel, resume, plan change, and management links pass
