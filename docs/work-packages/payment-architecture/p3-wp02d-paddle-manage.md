# P3-WP02d — Paddle manage capability

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP03 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Implement Paddle subscription management in `PaddlePaymentAdapter.manage` (cancel, resume, plan change, and customer portal / payment-method update link). Note: owner decision — Paddle refunds are dashboard-only in v1, same as Stripe (self-service `refund` capability is omitted on purpose). Instead of a refund button, a Paddle subscriber sees the email-only refund request route / support email contact per the Refund Policy.

## Tasks

- [ ] Implement `cancel` (`POST /subscriptions/{id}/cancel`), `resume` (`PATCH /subscriptions/{id}` `{ scheduled_change: null }`), `changePlan` (`PATCH /subscriptions/{id}`), and `managementLinks`.
- [ ] Hide self-service refund UI for Paddle rows.

## Exit gate

- [ ] Deno unit tests for cancel, resume, plan change, and management links pass
