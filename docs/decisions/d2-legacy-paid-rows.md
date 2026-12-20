# Decision Record D2: Legacy Paid Rows and Entitlement Cutover

- **Date:** 2026-12-13
- **Status:** **Accepted** (2026-12-13)
- **Related:** `2026-12-13-post-go-live-shared-links-and-entitlement.md` (archived incident report), `AGENTS.md`

## Context

All frontend billing surfaces read exclusively from the active neutral billing tables (`payments` and `billing_subscriptions`). However, `supabase/functions/_shared/menu-repository.ts` still contained fallback reads to the retired legacy tables (`menu_purchases` and `subscriptions`) when the neutral tables returned zero rows. This created an entitlement split-brain (free accounts with dormant legacy rows could export clean PDFs) and added wasted round-trips, while removing the fallbacks blindly could lock out genuine pre-cutover buyers.

## Decision

1. **Reconcile first:** Audit every legacy row in `menu_purchases` and `subscriptions` that currently grants access and has no equivalent row in `payments` or `billing_subscriptions`.
2. **Backfill genuine live payments:** Any genuine live customer purchase or active subscription found only in the legacy tables must be backfilled into the neutral tables (`payments` / `billing_subscriptions`) before fallbacks are removed. **Never remove access a customer paid for.**
3. **Remove legacy fallbacks:** Once reconciliation and any required backfill are complete, remove all legacy table fallbacks so `payments` and `billing_subscriptions` are the sole source of entitlement truth, and expand `src/__tests__/legacyPaymentReadersGuard.test.ts` to catch `.rows(...)` reads as well as `.from(...)`.

## Gate A Evidence & Owner Confirmation (Passed `2026-12-13`)

- **Read-only SQL audit (`2026-12-13`):**
  - `menu_purchases`: found 3 `status = 'paid'` rows — all `provider = 'stripe'`, `cs_test_…` Stripe Sandbox test sessions from Nov 13–15, 2026; 0 rows in `payments`.
  - `subscriptions`: found 6 rows — all `tier = 'free'`, `stripe_subscription_id = NULL`, `billing_cycle = NULL`.
- **Targeted menu check:** Confirmed `7795d672…` (`7795d672-12e1-4717-b439-cdc18efca5c9`) and `1abcc8c4…` (`1abcc8c4-4d73-44c5-a536-4494c609bc71`) each had a `status = 'paid'` `cs_test_…` row in `menu_purchases`, while control `ebf2547f…` (`ebf2547f-182e-4725-a12e-72245322ec71`) had `status = 'refunded'`.
- **Owner confirmation (`2026-12-13`):** Owner confirmed all legacy rows were Stripe Sandbox test records created prior to the Stripe/Paddle multi-provider upgrade — **0 genuine live customer purchases required backfill**.

## Consequences & Resolution

- Legacy fallbacks in `supabase/functions/_shared/menu-repository.ts` were removed and `src/__tests__/legacyPaymentReadersGuard.test.ts` was tightened in **PR #224** (merged at `5d052534`).
- The updated bundle was deployed across all 7 Edge Functions bundling `_shared/menu-repository.ts` (`admin-menu-content`, `authorize-menu-export`, `export-menu`, `generate-menu`, `menu-content`, `menu-og`, `shared-menu`) and verified by post-release smoke tests on `2026-12-13`.
