# Stage 7 — SQL / Storage review plan, NOT executed

Requires exact Stage 7 authorization and separate `CONFIRM WIPE`, approved billing/legal retention exemptions, and a fresh inventory. This document is **not executable SQL**, not a migration, and not a grant to delete anything. No jobs or wipe were run.

## Keep identities, reset all application data

Retain **all four** auth identities: `info@eatae.xyz` (admin), `info.shiapenn@gmail.com` (one-time purchase testing), `kr.shiapenn@gmail.com` and `valtteripenn@gmail.com` (subscription testing). Remove **no users** through SQL or the managed Auth API. All four accounts' menus, recipes, purchases and exports are included in a future authorized wipe so they start clean. Each keeps its profile, existing role rows (including the administrator), one free-plan subscription scaffold and a fresh zeroed usage counter through established provisioning. Unexpected users/orphans require separate approval; never infer deletion authority.

## FK-safe SQL transaction plan

Recheck every public FK and trigger before execution; do not disable constraints, use blanket CASCADE or TRUNCATE. Service context only. Snapshot current counts and exact targets without copying private recipe content into reports.

1. Delete `menu_feedback` and `menu_recipes` (both reference `saved_menus`, CASCADE), then `menu_events`, `feedback`, `waitlist_signups`, and `generation_requests` (menu FK SET NULL but deleting first avoids orphan/tombstone leftovers).
2. Delete `payment_contexts` and **all `menu_purchases`, including kept accounts' purchases**, only after explicit approval to remove sandbox financial records. Purchases reference menus with SET NULL; delete before menus so there is no retained receipt granting access. Refund-retention trigger/paid history effects must be validated in disposable tests.
3. Service-delete **all `saved_menus`**, including retained accounts'. Lifecycle/provenance guards stay enabled; verify service behavior in disposable tests first. Counter triggers may recreate/update usage rows, so usage cleanup comes **after** menu removal.
4. Delete/reset **all `usage_counters`**, `rate_limit_windows`; consolidate/reset sandbox `subscriptions` only after external subscription cancellation/reconciliation is separately authorized. Clear every retained account's `stripe_customer_id`, `stripe_subscription_id`, pending tier/interval/cancellation dates and payment references; set one free scaffold per user and reset usage. Deleting all `menu_purchases`/`payment_contexts` above clears checkout sessions, payment-intent/provider references and pending checkouts. Inventory all billing-reference columns first; never leave active sandbox identifiers on account scaffolds. Clearing an ID does **not** cancel the external subscription. No Stripe action is authorized now.
5. Preserve all four profiles, existing role rows and auth identities; no identity removal. Configuration plans/tier limits remain unchanged. Report orphan rows for separate approval.
6. Postcheck: zero targeted menus/recipes/purchases/events/feedback/contexts/rate windows/waitlist/export objects; the same four users/profiles/roles; exactly one free subscription and zeroed usage scaffold per user; administrator retained; no active sandbox customer/subscription/checkout/payment references. Fail closed on survivors or unresolved external subscriptions.

## Preserve configuration and legal data

Keep `app_settings` **including all billing price/product keys and values**, offer/limit/copy/sharing settings, `app_settings_history`, `option_catalog`, `option_policy_versions`, `option_policy_current`, all plan/tier configuration and migrations/journals/reference seeds. Account-specific sandbox identifiers are cleared; global billing settings are **not** wiped or silently cleared. Their settings-only live replacement is a separate Stage 8 gate in `stripe-go-live.md`. Historical audit values/actors remain unchanged. Preserve current bilingual legal JSON and uploaded source Markdown; no live legal table exists. Preserve bucket configuration/policies and renderer/fonts. Production has no `payment_events`/`export_jobs`.

## Storage plan

Inventory Storage API recursively, not only metadata rows. Prior snapshot: `menu-exports` **31 objects**, `avatars` **2 objects**; not fresh execution counts. Record exact bucket/path mapping and recheck immediately before deletion. Future approved wipe removes all menu exports **for all four retained accounts**, in exact-path Storage API batches. Retain their avatars unless separately approved; unexpected/orphan avatars require approval. Never SQL-delete Storage metadata. Unknown paths/list/existence failures halt the bucket. Re-list zero targeted exports; preserve all auth identities and bucket configuration.

## Post-wipe acceptance (future authorization only)

After the transaction/Storage manifest is approved and executed, use a new throwaway menu to verify one new Menu Pass purchase and a fresh subscription create new customer/subscription references, fulfill once, grant current resolver access and appear in the correct account UI. Confirm no old pending session/reference can replay into the clean account. Sandbox/live environment and purchase authority must be explicitly selected at that future gate; this plan creates **no checkout** now and does not bypass owner-performed live Stage 8 verification. Verify every retained user can sign in with profile/role/free limits/zero usage intact.

Financial retention and active sandbox subscription handling must be explicitly resolved before execution; this plan does not cancel/refund anything. SQL and Storage are not atomic together: persist an approved exact-path operation manifest, perform retry-safe Storage removal, then validate SQL postconditions; failures require reporting/reconciliation, never synthetic success.

## Read-only per-account inventory, October 31, 2026 02:52 UTC

Counts are metadata queries, not permission to execute a wipe. Export counts use mapped Storage metadata owner prefixes, not a privileged recursive Storage API dry run.

| Kept account            | Admin | Menus | Recipes | Purchases | Subscription rows | Usage rows | Export files |
| ----------------------- | ----- | ----- | ------- | --------- | ----------------- | ---------- | ------------ |
| info@eatae.xyz          | yes   | 7     | 28      | 0         | 1                 | 1          | 0            |
| info.shiapenn@gmail.com | no    | 20    | 80      | 7         | 1                 | 1          | 30           |
| kr.shiapenn@gmail.com   | no    | 4     | 20      | 0         | 1                 | 1          | 1            |
| valtteripenn@gmail.com  | no    | 2     | 8       | 0         | 1                 | 1          | 0            |

Global read-only postcheck: **4 users, 33 menus, 136 recipes, 7 purchases, 33 Storage objects, 0 scheduled jobs**. No row was changed. Reinventory at the separately authorized execution gate; figures can change through normal owner use.

## Dry run, October 31, 2026 07:50 UTC (GO STAGE 7, read-only)

Reviewable script: `docs/phase10-stage7-wipe.sql` (not executed). Delete targets: 33 menus, 136 recipes, 1 menu rating, 17 events, 2 feedback, 19 generation requests, 7 paid purchases (7 session IDs, 2 payment refs), 0 payment contexts, 0 waitlist, 23 rate windows, 31 export files. Kept: 4 users/profiles, 1 admin role, 143 settings (8 billing ID keys), 119 history, 97 options, 1 policy, 2 avatars. Not targeted pending approval: 3 orphan free subscription rows and 1 orphan zeroed usage row. Blockers: kr.shiapenn's sandbox Home Chef annual subscription is still active in Stripe until 2027-10-28 (cancel at period end) and check-subscription re-links it by email, so clearing IDs alone does not reset that account; Storage removal needs the service credential.

## Execution, October 31, 2026 (CONFIRM WIPE)

SQL part done: backup snapshot (migration `0022_stage7_pre_wipe_backup.sql`), then one transaction; all postchecks passed. Storage export removal, the Stripe sandbox subscription and the orphan rows remain open as listed in the dry run.

## Cleanup completion, October 31, 2026 08:15 UTC

Owner-authorized follow-up: 3 orphan plan rows and 1 orphan usage row deleted in one checked transaction. App Stripe key confirmed test mode; kr.shiapenn's sandbox subscription canceled immediately (webhook processed `subscription.deleted`, row now free); both sandbox customers deleted. All 31 export files removed by a temporary admin-gated function reusing the shared cleanup, then the function and its source were deleted. Backup rows emptied; dropping the empty backup schema waits for the owner's breaking-migration permission. Final: 4 users/profiles, admin role, 0 wiped rows, 0 exports, 0 Stripe IDs, settings fingerprint unchanged.

## Second wipe — tables added since the first run

The second run (before Stripe live) also targets: `pdf_export_log` (refund-eligibility export log), `subscription_starts` (set-once first-cycle record; its trigger blocks UPDATE only, so DELETE is allowed), `subscription_refunds` (deleted before the plan reset so the regrant guard cannot fire), `export_cleanup_codes` (single-use hashes), Menu Pass refund facts (`refunded_amount_cents`, `refunded_at`, title snapshot — removed with their `menu_purchases` rows), the new `subscriptions.cancel_at` column, and `profiles.subscription_end_notice_dismissed`. Snapshot goes to a new private `stage7b_backup` schema. `app_settings_history` is immutable and kept. The three Stage 6 cron jobs are kept.

## Second dry run, November 3, 2026 04:55 UTC (read-only after the Stripe step)

Stripe step done first: app key is `sk_test_` on the "Eatae sandbox" account; 0 active/trialing/past-due subscriptions (3 already canceled); 0 open checkout sessions; both sandbox customers (info.shiapenn, kr.shiapenn) deleted, 0 remain. Delete targets: 7 menus (kr 6, info.shiapenn 1), 28 recipes, 0 ratings, 4 events, 0 feedback, 0 waitlist, 7 generation requests, 4 purchases (2 paid, 1 refunded, 1 failed; all `cs_test_`), 0 payment contexts, 35 rate windows, 3 export-log rows, 2 subscription starts, 2 subscription refunds, 0 one-time codes, 1 orphan free plan row (deleted auth user, no profile). Reset: 2 plan rows carrying deleted customer IDs, 2 non-zero usage rows. Kept: 4 users/profiles, 1 admin role, 143 settings (fingerprint `401112a3…`; 12 subscription keys incl. 8 price/product IDs, 6 limits, 5 offers), 136 history, 97 options, 1 policy, 3 cron jobs, 2 avatars. Storage `menu-exports`: 0 objects. Waiting for CONFIRM WIPE.

## Second execution, November 3, 2026 (CONFIRM WIPE)

Backup `stage7b_backup` (migration `0032`) matched the dry run, then one transaction with all postchecks passed. Final: 4 users/profiles, admin role, 4 clean free plans with no Stripe IDs, 4 zeroed usage counters, 0 rows left in every wiped table, settings fingerprint `401112a3…` unchanged (143 settings, 8 billing IDs, 136 history), 3 cron jobs, 2 avatars. Storage `menu-exports` had 0 objects, so the cleanup route had nothing to remove and was not invoked. Stripe sandbox: 0 customers, 0 open checkouts. Dropping the backup schemas waits for owner acceptance.
