# P3-WP02d — Paddle manage capability

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP03 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Implement Paddle subscription management in `PaddlePaymentAdapter.manage` (cancel, resume, plan change, and customer portal / payment-method update link). Note: self-service `refund` capability for Paddle v1 is omitted on purpose (refunds are issued in the Paddle dashboard; the app hides self-service refund for Paddle).

## Tasks

- [ ] Implement `cancel` (`POST /subscriptions/{id}/cancel`), `resume` (`PATCH /subscriptions/{id}` `{ scheduled_change: null }`), `changePlan` (`PATCH /subscriptions/{id}`), and `managementLinks`.
- [ ] Hide self-service refund UI for Paddle rows.

## Exit gate

- [ ] Deno unit tests for cancel, resume, plan change, and management links pass
