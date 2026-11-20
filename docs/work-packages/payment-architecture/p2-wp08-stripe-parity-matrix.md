# P2-WP08 — Stripe parity scenario matrix

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP06 · **Estimate:** 1 days
- **Status:** done
- **Gate type:** both
- **Actor:** Antigravity, Owner (Stripe test dashboard)

## Goal

Run the 23-scenario matrix against Stripe test mode. The contract suite already passed in P2-WP02.

## Tasks

- [ ] Run every scenario; record outcome per row.
- [ ] The hosted Stripe test webhook is allowed for this gate (before Paddle go-live only, DL13).

## Exit gate

- [ ] All 23 scenarios pass and are recorded
- [ ] `bun run verify`, DB suites and Deno tests green in CI

## Manual Lovable actions

- None beyond the release train already applied.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp08.md

## Evidence

### Automated Verification

- TypeScript check (`bun run typecheck` -> `tsc -p tsconfig.app.json --noEmit && tsc -p tsconfig.node.json --noEmit`): covers all `src/` including `src/__tests__/`.
- Automated suites (`main` CI `44472650797` @ `02fd2689` & PR #68 CI `44472679965` @ `e99bff71`):
  - Vitest: `98 passed | 1 skipped` (99 files), `1134 passed | 7 skipped` (1141 tests)
  - Deno: `202 passed` (`201` + FA3 test on `main`)
  - Guards, format, lint, typecheck, build, browser regressions & dependency audit: `8/8` CI jobs success
- Key merged PRs: `#77` (`cfd90e9f`), `#78` (`a005376c`), `#79` (`40092974`), `#80` (`a8f576eb`), `#81` (`58f8b500`), `#82` (`2e1618c7`), `#83` (`16320e96`), `#84` (`474c2f80`), `#85` (`85e4e62c`), `#86` (`0ffc29c8`, CI `44446437659`), `#87` (`0b2ced34`, CI `44460293425`), `#88` (`02fd2689`, CI `44472650797`), `#89` (`4fe04ffb`), `#68` (`872bf3e5`, CI `44472679965`).

### Exit-Gate Sign-Off Checklist (GA1)

- [x] Scenario matrix 8.4 (all cells 1-15a PASS across `p2-wp03`, `p2-wp04`, `p2-wp06`; Account D renewal/past due/recovery PASS; scheduled downgrade at period end ACCEPTED via live schedule + named unit tests).
- [x] Disposable Postgres replay produces identical schema/function state (`49` active SQL files, `apply_payment_event` md5 `094fb07fd4e36f3890d7c0fb1302c31d`).
- [x] No Stripe SDK or `api.stripe.com` references outside `supabase/functions/_shared/payments/stripe/` (PR #68 `872bf3e5` empties the legacy boundary allowlist to `0` files).
- [x] All automated suites green (Vitest, Deno, disposable Postgres DB suites, guards, `typecheck`).
- [x] Post-sign-off steps completed:
  1. PR #68 merged to `main` (`872bf3e5`, removes 6 legacy functions, `config.toml` entries, dead shared files, and empties the Stripe boundary allowlist).
  2. Window 6 deploy completed (changed active functions + frontend published).
  3. Legacy Stripe webhook endpoint (`/functions/v1/stripe-webhook`) deleted in Stripe Dashboard (`/functions/v1/payment-webhook/stripe-sandbox` active).
  4. All 6 retired functions (`stripe-webhook`, `check-subscription`, `customer-portal`, `resume-subscription`, `verify-menu-purchase`, `sync-stripe-price`) undeployed and verified absent.
  5. `STRIPE_WEBHOOK_SECRET` removed (`STRIPE_SECRET_KEY` remains platform-managed and unused; `STRIPE_SECRET_KEY_SANDBOX` and `STRIPE_WEBHOOK_SECRET_SANDBOX` active).

### Phase 2 Closed Facts & Sign-Off Report

- **Closed date:** 2026-11-20
- **Final `main` SHA (at Phase 2 close):** `872bf3e5` (PR #68 merged; prior GA1 sign-off `4fe04ffb`, PR #89)
- **Hosted DB state:** `apply_payment_event` md5 `094fb07fd4e36f3890d7c0fb1302c31d`, `49` active SQL migrations
- **Active provider:** Stripe sandbox (`ENABLED_PAYMENT_ROUTES`, `STRIPE_SECRET_KEY_SANDBOX`, `STRIPE_WEBHOOK_SECRET_SANDBOX`; `paddle` disabled)

```text
=== PHASE 2 EXIT-GATE SIGN-OFF ===
1. Scenario Matrix:
   - Cells 1..15a (Account B & Account C): PASS (PR #84 474c2f80, PR #85 85e4e62c, PR #87 0b2ced34, PR #88 02fd2689; 7/7 /checkout/return UUIDs, stale-tab cancel, /pricing <-> Billing live refresh, Account C cus_VefXwADArW9vAF purchase)
   - Cell 15b (Account D test clock cus_VenJKgepM5fZIa / 8d5e69a0-d03f-44cd-93af-cacfb1fb7ba7): PASS (renewal 0816c912 paid 999 w/ receipt, 2027-01-19; past_due w/ entitlement active, "Payment past due" + Update payment method; recovery c5b7dbb4 paid w/ receipt, active, notice gone)
   - Cell 15c (Scheduled downgrade at period end): ACCEPTED (Account B live SubscriptionSchedule "Switches to Monthly on November 18, 2027" + manage-subscription.test.ts AV2 & AX1/AX4 tests)
2. Disposable Postgres Replay:
   - scripts/db-tests/run.sh: 93 migrations replayed; 49 active SQL files (count 49); apply_payment_event md5 094fb07fd4e36f3890d7c0fb1302c31d; launch-path (49), lifecycle (43), payment-retention (16), billing-settings (4), refund-eligibility (43), export-credit (13), export-cleanup-code (33), subscription-entitlement (7), subscription-refunds (11), billing-rate-limit (5), email-status (4), recovery-flight (5), menu-pass-refund (9), payment-neutral-tables (38), payment-safety-triggers (13), payment-core-functions (40), payment-apply-ref (11), replay-events (4), payment-operational-functions (44), payment-cutover (10), p2_wp05_rollback.sql verified.
3. Stripe Boundary Guard (after PR #68):
   - Provider boundary guard PASS: 0 Stripe allowlisted, 0 Paddle allowlisted; stripeBoundaryGuard.test.ts LEGACY_PR68_ALLOWLIST = 0 files.
4. Automated Suites (main CI 44472650797 @ 02fd2689 & PR #68 CI 44472679965 @ e99bff71):
   - Vitest: 98 passed | 1 skipped (99 files), 1134 passed | 7 skipped (1141 tests)
   - Deno: 202 passed (201 + FA3 test on main)
   - Guards, format, lint, typecheck, build, browser regressions & dependency audit: 8/8 CI jobs success
   - Key merged PRs: #77 (cfd90e9f), #78 (a005376c), #79 (40092974), #80 (a8f576eb), #81 (58f8b500), #82 (2e1618c7), #83 (16320e96), #84 (474c2f80), #85 (85e4e62c), #86 (0ffc29c8, CI 44446437659), #87 (0b2ced34, CI 44460293425), #88 (02fd2689, CI 44472650797), #89 (4fe04ffb)
5. PR #68 Merge & Legacy Retirement:
   - PR #68 (chore/retire-legacy-stripe-functions, merge 872bf3e5, CI 44472679965): MERGED
   - Window 6 deploy & frontend publish: create-checkout, delete-menu-permanently, get-billing-status, get-purchase-receipt, manage-subscription + frontend publish
   - Legacy webhook (/functions/v1/stripe-webhook) deleted; /functions/v1/payment-webhook/stripe-sandbox active
   - 6 retired Edge Functions undeployed & verified absent
   - STRIPE_WEBHOOK_SECRET removed (STRIPE_SECRET_KEY platform-managed and unused)
```
