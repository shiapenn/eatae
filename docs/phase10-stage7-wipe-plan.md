# Stage 7 — SQL / Storage review plan, NOT executed

Requires exact Stage 7 authorization and separate `CONFIRM WIPE`, approved billing/legal retention exemptions, and a fresh inventory. This document is **not executable SQL**, not a migration, and not a grant to delete anything. No jobs or wipe were run.

## Keep identities, reset all application data

Retain **three** auth identities: `info@eatae.xyz` (admin), `info.shiapenn@gmail.com`, `kr.shiapenn@gmail.com`. All three accounts' menus, recipes, purchases and exports are deliberately included in the future wipe so they start clean. The fourth identity is removed only through the managed Auth API after its application dependencies are gone. Do not directly alter managed Auth tables. Preserve the admin role and profiles for the three retained identities; retain/reset their free-tier account scaffolding after billing reconciliation is approved.

## FK-safe SQL transaction plan

Recheck every public FK and trigger before execution; do not disable constraints, use blanket CASCADE or TRUNCATE. Service context only. Snapshot current counts and exact targets without copying private recipe content into reports.

1. Delete `menu_feedback` and `menu_recipes` (both reference `saved_menus`, CASCADE), then `menu_events`, `feedback`, `waitlist_signups`, and `generation_requests` (menu FK SET NULL but deleting first avoids orphan/tombstone leftovers).
2. Delete `payment_contexts` and **all `menu_purchases`, including kept accounts' purchases**, only after explicit approval to remove sandbox financial records. Purchases reference menus with SET NULL; delete before menus so there is no retained receipt granting access. Refund-retention trigger/paid history effects must be validated in disposable tests.
3. Service-delete **all `saved_menus`**, including retained accounts'. Lifecycle/provenance guards stay enabled; verify service behavior in disposable tests first. Counter triggers may recreate/update usage rows, so usage cleanup comes **after** menu removal.
4. Delete/reset **all `usage_counters`**, `rate_limit_windows`; remove obsolete sandbox `subscriptions` only after Stripe subscription cancellation/reconciliation is separately authorized. No Stripe action is authorized now. Leave three retained users with exactly one valid free subscription/zero usage scaffold via the established provisioning mechanism; remove orphan scaffold rows after IDs have been inventoried.
5. Remove non-kept `user_roles`/`profiles` only. Preserve three kept profiles and admin role. Use managed Auth API to remove only the non-kept identity after SQL commit/Storage cleanup; never issue SQL DELETE on `auth.users` or managed system tables.
6. Postcheck: zero menus/recipes/purchases/events/feedback/contexts/rate limits/waitlist and export objects; precisely three auth identities, three zeroed usage/free subscriptions, administrator role on `info@eatae.xyz`. Report any surviving orphan rows; fail closed, no inferred success.

## Preserve configuration and legal data

Keep `app_settings` **including every billing price/product key, offer/limit/copy/sharing setting**, `app_settings_history`, `option_catalog`, `option_policy_versions` and `option_policy_current`; keep all migrations/journals and configuration/reference seeds. Preserve historical audit actor UUIDs even when the non-kept identity goes away (no FK requires rewriting them). Keep source-controlled immutable legal JSON, version-lock, registry and all source Markdown; there is no live legal table to wipe. Keep bucket configuration/policies and renderer/fonts. No `payment_events` or `export_jobs` exist in production, so neither is named in executable dependencies.

## Storage plan

Inventory Storage API recursively, not only metadata rows. Current metadata: `menu-exports` **31 objects**, `avatars` **2 objects**. Record exact bucket/path mapping and recheck immediately before deletion. Future approved wipe removes all menu exports **for retained accounts too**, using Storage API batches with exact paths. Retain kept-user avatars unless owner explicitly approves resetting them; remove only mapped non-kept avatar paths. Never SQL-delete Storage metadata. Unknown paths/list/existence failures halt that bucket. Re-list and prove zero export objects before removing non-kept Auth identity; preserve bucket configurations.

Financial retention and active sandbox subscription handling must be explicitly resolved before execution; this plan does not cancel/refund anything. SQL and Storage are not atomic together: persist an approved exact-path operation manifest, perform retry-safe Storage removal, then validate SQL postconditions; failures require reporting/reconciliation, never synthetic success.
