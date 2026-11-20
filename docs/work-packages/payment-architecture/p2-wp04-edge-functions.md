# P2-WP04 — Rewrite billing edge functions

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP02, P2-WP03 · **Estimate:** 2.5 days
- **Status:** done
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (deploy)

## Goal

Rewrite user-facing billing functions on the neutral router.

> [!IMPORTANT]
> **Missing Amount Guardrail:** The 15 baseline price literals include silent amount fallbacks `?? 499` in legacy payment paths (`fulfillment.ts:239` and `288`, `stripe-adapter.ts:46`, `check-subscription:207`, `verify-menu-purchase:176` and `232`, `create-checkout:185`). **Rule:** Adapters and handlers must raise a typed error when an amount is missing; never default to a price.

## Tasks

- [ ] `create-checkout`, `manage-subscription`, `get-billing-status` (replaces `check-subscription`), `get-payment-status`, `get-purchase-receipt`, `sync-catalog` (Stripe), `delete-account` update.
- [ ] Replace silent `?? 499` amount fallbacks with explicit typed error validation.
- [ ] Keep old function names deployed until P2-WP06 is published; delete them in a follow-up after the window.
- [ ] Preserve existing rate limits, opaque error references and the origin allowlist.

## Exit gate

- [ ] Deno tests for validation, authorization and error shapes pass
- [ ] Old function names still respond during the window

## Manual Lovable actions

- Lovable: deploy all listed functions in release-train step 2.
- **Phase 2 release train.** P2-WP04, P2-WP05 and P2-WP06 may merge as separate pull requests but are applied in ONE maintenance window, in this order: (1) Lovable applies the cutover migration (P2-WP05); (2) Lovable deploys the functions (P2-WP03, P2-WP04, P2-WP07); (3) Lovable publishes the frontend (P2-WP06). Old function names stay deployed until P2-WP06 is published, so the live app never calls a deleted function. `rollback.sql` (P2-WP05) reverses step 1 with one apply.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp04.md

## Evidence

### Scenario Matrix (Stripe Sandbox, Accounts B & C)

| #   | Cell                                                              | Expected                                                                                                                                                                   | Evidence                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2   | Monthly -> Annual upgrade                                         | Immediate upgrade via `now_prorated`; card updates without refresh; proration rows (`8901` `c5fa7dac`, `8902` `8de7eb1c`, `0` `a1d77ac0`) with receipt                     | **PASS** (Sitting 1 + Cell D live)                                                                                                                                                                                                                                                                                                                                                                         |
| 3   | Annual -> Monthly scheduled downgrade                             | Subscription schedule created/updated (`proration_behavior=none`, `end_behavior=release`); `Switches to Monthly on November 18, 2027` survives reload                      | **PASS** (Cell D live)                                                                                                                                                                                                                                                                                                                                                                                     |
| 6   | Menu Pass purchase, receipt, partial refund (`$2.00`), repurchase | Menu unlocks; Receipt opens; `b251dc0b` `refunded_amount_cents=200` (`0045`); entitlement revoked; repurchase on `422eae17` succeeds                                       | **PASS** (Sitting 1 + live verification)                                                                                                                                                                                                                                                                                                                                                                   |
| 8   | Home Chef purchase, receipt & return page                         | Active `03acca86` / `a2a2bef5`, payment `d463878a` paid 999 with receipt; lands on `Successfully subscribed` with `View menus` & `Billing & Purchases`                     | **PASS** (Window 3 verified live)                                                                                                                                                                                                                                                                                                                                                                          |
| 9   | Cancel at period end via portal                                   | `cancel_at` persisted (`0047`), Stripe "Scheduled to cancel on Nov 18, 2027, 8:54 AM", DB `a2a2bef5` correct; `cancel_at` UI read & `cancellation_already_scheduled` fixed | **PASS** (data PASS live; UI `cancel_at` read & stale-tab 409 fixed in PR #85 `85e4e62c`)                                                                                                                                                                                                                                                                                                                  |
| 10  | Resume before period end & with schedule attached                 | Clears `cancel_at_period_end` / `cancel_at`; preserves attached schedule without refresh                                                                                   | **PASS** (verified live on Window 3 & Window 4: cancel + resume with schedule attached)                                                                                                                                                                                                                                                                                                                    |
| 13  | Second cancel from a stale tab                                    | Returns `409 cancellation_already_scheduled` and friendly message, refreshes card                                                                                          | **PASS** (verified live on Window 5: stale-tab cancel shows `Cancellation scheduled` and `Resume` at once)                                                                                                                                                                                                                                                                                                 |
| 15a | Account C purchase with test-clock customer                       | Checkout reuses `payment_customers` row `cus_VefXwADArW9vAF`; `current_period_end` = clock frozen time + 1 month                                                           | **PASS** (verified live: user `259591b2-d13f-4020-8d7b-e89d4668f4da`, payment `08930559` paid 999, `billing_subscriptions 6ecfe03e` active, `current_period_end 2026-12-19T03:37:53Z`, entitlement active)                                                                                                                                                                                                 |
| 15c | Scheduled downgrade at period end                                 | Annual -> Monthly `SubscriptionSchedule` (`proration_behavior=none`, `end_behavior=release`) switches at period end                                                        | **ACCEPTED** (Stripe test-clock limit prevents advancing 1 year; covered by Account B live schedule `"Switches to Monthly on November 18, 2027"` + unit tests `manage-subscription (AV2): annual -> monthly downgrade schedules next_renewal without proration` & `StripeRestClient + StripePaymentAdapter (AX1 & AX4)` in `supabase/functions/manage-subscription/__tests__/manage-subscription.test.ts`) |
