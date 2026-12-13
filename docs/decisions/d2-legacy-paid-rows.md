# Decision Record D2: Legacy Paid Rows and Entitlement Cutover

- **Date:** 2026-12-13
- **Status:** **Pending Gate A**
- **Related:** `docs/incidents/2026-12-13-post-go-live-shared-links-and-entitlement.md`, `AGENTS.md`

## Context

All frontend billing surfaces read exclusively from the active neutral billing tables (`payments` and `billing_subscriptions`). However, `supabase/functions/_shared/menu-repository.ts` still contained fallback reads to the retired legacy tables (`menu_purchases` and `subscriptions`) when the neutral tables returned zero rows. This created an entitlement split-brain (free accounts with dormant legacy rows could export clean PDFs) and added wasted round-trips, while removing the fallbacks blindly could lock out genuine pre-cutover buyers.

## Decision

1. **Reconcile first:** Audit every legacy row in `menu_purchases` and `subscriptions` that currently grants access and has no equivalent row in `payments` or `billing_subscriptions`.
2. **Backfill genuine live payments:** Any genuine live customer purchase or active subscription found only in the legacy tables must be backfilled into the neutral tables (`payments` / `billing_subscriptions`) before fallbacks are removed. **Never remove access a customer paid for.**
3. **Remove legacy fallbacks:** Once reconciliation and any required backfill are complete, remove all legacy table fallbacks so `payments` and `billing_subscriptions` are the sole source of entitlement truth, and expand `src/__tests__/legacyPaymentReadersGuard.test.ts` to catch `.rows(...)` reads as well as `.from(...)`.

## Gate A Requirement (Blocking)

This decision remains **Pending Gate A** until the owner runs the read-only Gate A SQL queries in Lovable's SQL editor and confirms:

- Every access-granting legacy row without a neutral-table equivalent is either **(a) backfilled** or **(b) confirmed not a genuine purchase**.
- The reported menus (`7795d672-12e1-4717-b439-cdc18efca5c9` and `1abcc8c4-4d73-44c5-a536-4494c609bc71`, with `ebf2547f-182e-4725-a12e-72245322ec71` as control) are checked to confirm whether dormant legacy purchase rows caused the unauthorized PDF exports. (If they have no legacy rows, stop and re-investigate before proceeding with WP-3.)

## Consequences

- Once Gate A passes, **WP-3 (Entitlement source of truth)** removes the legacy fallbacks and redeploys all Edge Functions that bundle `menu-repository.ts`.
