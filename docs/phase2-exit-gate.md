# Phase 2 Exit-Gate Evidence

## 1. Scenario Matrix (Stripe Sandbox, Account B)

| #   | Cell                                                             | Expected                                                                                                                                                                 | Evidence                            |
| --- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| 1   | Records UI check                                                 | Billing shows Subscription records; Purchased Menus shows Purchase records                                                                                               | PASSED (Sitting 1 pre-Window 2)     |
| 2   | Monthly -> Annual upgrade                                        | Immediate upgrade via `now_prorated`; card updates without refresh; $0 payment row (`a1d77ac0`) with receipt                                                             | PASSED (Sitting 1 pre-Window 2)     |
| 3   | Executor proof (full refund `$99` payment `a2d5494d`)            | `payments.status=refunded`, `refunded_amount_cents=9900`, `billing_subscriptions=canceled`, entitlement revoked, `payment-webhook` issues `DELETE /v1/subscriptions/...` | PENDING (owner running in parallel) |
| 4   | Free-plan Menu Pass + Receipt + Partial refund (`$2.00`)         | Menu unlocks; Receipt opens; `refunded_amount_cents=200` (`0045`); entitlement revoked                                                                                   | PENDING (owner running in parallel) |
| 5   | Dispute (`4000 0000 0000 0259`)                                  | `payments.status=disputed`; entitlement revoked; `Disputed` badge in Purchase records                                                                                    | PENDING (owner running in parallel) |
| 6   | Buy Home Chef Annual again                                       | Active Annual subscription restored                                                                                                                                      | PENDING (after Window 2)            |
| 7   | Annual -> Monthly scheduled downgrade                            | Subscription schedule created/updated (`proration_behavior=none`, `end_behavior=release`); `Switches to Monthly on <date>` shown on reload                               | PENDING (after Window 2)            |
| 8   | Cancel at period end via portal                                  | Portal redirects back to `/account/billing`; `cancel_at` persisted (`0047`); card shows `cancel_scheduled` + cancel date + `Resume`                                      | PENDING (after Window 2)            |
| 9   | Resume before period end                                         | Clears `cancel_at_period_end=false` and `cancel_at=""`; releases any attached schedule; card returns to `renewing`                                                       | PENDING (after Window 2)            |
| 10  | Test clock: renewal, past due, scheduled downgrade at period end | `invoice.paid` creates renewal row with receipt; `past_due` reflected; scheduled downgrade applies Monthly at `period_end`                                               | PENDING (Sitting 2)                 |

## 2. Automated Verification Evidence

- Disposable Postgres replay harness (`scripts/db-tests/run.sh`): `48` active SQL files (through `0047_apply_payment_cancel_at.sql`), launch-path (49 checks), lifecycle, replay-events (4 checks), payment-operational-functions (44 checks), payment-cutover (10 checks), payment-apply-ref (10 checks), rollback verified.
- Stripe boundary guard (`src/__tests__/stripeBoundaryGuard.test.ts`): zero `api.stripe.com` or Stripe SDK imports outside `supabase/functions/_shared/payments/stripe/` (except PR #68 legacy allowlist).
- Vitest & Deno suites: run via `bun run verify` and `deno test` (see CI run for final counts).

## 3. Phase 5 Known Gaps

1. `correlation_id` on `payment_events` is `NULL` (deferred to Phase 5).
2. Refund-before-checkout tombstone for a subscription is created with `kind = 'menu_pass'` (Phase 5 data-quality gap).
3. `partially_refunded` payment status (Scenario 8.4) is deferred to Phase 5 (`0045` persists `refunded_amount_cents` with `status = 'refunded'`).
4. `invoice.payment_succeeded` maps to `unknown` (`ignored`) in `StripePaymentAdapter` so `invoice.paid` is the single invoice-payment source of truth.
5. Stripe customer credit balance on plan changes can absorb an invoice total, producing a `$0` (`amount_cents = 0`) paid row (`Plan change`).
6. `AO1` real-database CI harness moves to Phase 5.
7. Switch from standard Stripe secret key (used in sandbox) to restricted Stripe keys before live mode.
