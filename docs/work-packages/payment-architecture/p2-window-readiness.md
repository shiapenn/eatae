# Phase 2 Maintenance-Window Readiness Checklist

- **Runbook:** `docs/work-packages/payment-architecture/p2-release-runbook.md`
- **Plan:** `docs/plans/payment-architecture.md` (§8.1, §8.2)
- **Migration Rules:** `docs/plans/migration-conventions.md` (§1.1, §3.3, §3.4)

---

## 1. Window Preconditions Status

| Precondition                                                                             | Status      | Evidence / Notes                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 1 DB foundation (`0035`–`0040`, `01_payment_foundation.sql`)                       | READY       | 41 migrations applied on hosted DB (`0040_payment_foundation_queue_marker`); `payment_providers=2`, `payment_routes=2`, `catalog_prices=5`                                                                |
| P2-WP01 & P2-WP02 (`_shared/payments/core/**`, `_shared/payments/stripe/**`)             | MERGED      | PR #51 (`d06556af`), PR #41 (frozen v1 contract)                                                                                                                                                          |
| P2-WP03 (`payment-webhook/**`)                                                           | MERGED      | PR #42 (`9491f50c`)                                                                                                                                                                                       |
| P2-WP04a (`create-checkout`, `get-payment-status`, `get-purchase-receipt`)               | MERGED      | PR #54 (`2e71a84f`) + PR #55 (`5dbd318a`, `config.toml`)                                                                                                                                                  |
| P2-WP04b (`manage-subscription`, `get-billing-status`, `sync-catalog`, `delete-account`) | MERGED      | PR #60 (`0494c133`) + PR #61 (`e1bdaf5e`, `config.toml`)                                                                                                                                                  |
| P2-WP05 staged SQL & mechanical MD5 proof (AB2)                                          | MERGED      | PR #52 (`56c793c1`), PR #59 (`6ef2c67f`); all 10 replay MD5s == hosted audit MD5s; rollback restores all 10                                                                                               |
| P2-WP05 window migration PR (`0041_p2_wp05_payment_cutover.sql`)                         | DRAFT READY | PR #64 (`chore/window-migration-0041-cutover`, HOT — awaits architect approval at window)                                                                                                                 |
| P2-WP06 frontend cutover (`src/**`)                                                      | DRAFT READY | PR #62 (`task/p2-wp06-frontend`, HOT — awaits architect approval at window)                                                                                                                               |
| Release runbook aligned with hosted audit facts                                          | MERGED      | PR #63 (`c69a5e08`)                                                                                                                                                                                       |
| Sandbox secrets present in Lovable Secrets UI (by name only)                             | READY       | `STRIPE_SECRET_KEY_SANDBOX`, `STRIPE_WEBHOOK_SECRET_SANDBOX`, `ENABLED_PAYMENT_ROUTES=stripe:sandbox` (plus legacy Lovable-badged `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` retained until retirement) |
| Stripe unified webhook destination (sandbox)                                             | READY       | Exists in Stripe Sandbox, API version `2025-12-15.clover`, 12 subscribed events, URL `/functions/v1/payment-webhook/stripe-sandbox`                                                                       |
| Pre-cutover DB function MD5 gate (10 functions)                                          | VERIFIED    | Hosted `md5(pg_get_functiondef(p.oid))` equals disposable-Postgres replay MD5s for all 10 cutover functions                                                                                               |

---

## 2. Pre-Cutover & Post-Cutover MD5 Gate Reference

| Function                                                 | Pre-Cutover MD5 (Hosted = Replay)  | Expected Post-Cutover MD5          |
| -------------------------------------------------------- | ---------------------------------- | ---------------------------------- |
| `get_tier_limits(subscription_tier)`                     | `d89a50c3c0bfcf2c5cf7f1c7ccffe6ad` | `d89a50c3c0bfcf2c5cf7f1c7ccffe6ad` |
| `get_effective_limits()`                                 | `e9a3413464a5536c047a395c21793a8a` | `a2deefe2a3ba253e6b7208c33c1c2716` |
| `consume_usage_quota_for(text,uuid)`                     | `ba7795196f556b915e9de4026a01f962` | `213bcde3f34157177e9227ce983ff7d8` |
| `refund_eligibility_for(uuid,timestamp with time zone)`  | `f83b55e60b0fc7e40c1dde3dda04a3a3` | `46c187aae33401e138c7891a1c046549` |
| `expire_stale_pending_purchases()`                       | `06d858fa7cdd2b458b8acca613c8a566` | `e1b1eb8c6ddd007f3715a4f155013f82` |
| `menu_lifecycle_guard()`                                 | `de33f85af107804f7726fc1d1f815e24` | `39d321bbfd7151335f69c3e9b62449aa` |
| `restore_saved_menu(uuid)`                               | `fc039d358b5be4d285d5eb08ce41c842` | `9a23a0668cf7f7c1852156f857f70f90` |
| `purge_deleted_menus()`                                  | `4f47068e942fcecd7dec369bd3b7a367` | `767c9ef5eb9220df8e685bbedda547e0` |
| `update_setting(text,jsonb,integer,text,boolean,bigint)` | `0e4f3fd1209d2ec19dc54155f0520df7` | `db48b34493ab07f30817a9b61ad96e00` |
| `log_pdf_export(uuid,uuid,boolean,text)`                 | `188083b84257bcdbc9a1c92ee7dd8632` | `2c490b548bc65fe959d58af16b54fbab` |

---

## 3. Ordered Window Steps & Owners

| Step | Action                                                                                                                                                                                                                                  | Owner                                      |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 0    | Confirm hosted pre-cutover MD5s and counts (`41` migrations, `payment_providers=2`, `catalog_prices=5`)                                                                                                                                 | Owner + Lovable (`run_sql`)                |
| 1a   | Approve and merge PR #64 (`0041_p2_wp05_payment_cutover`) and PR #62 (P2-WP06 frontend) to `main`                                                                                                                                       | Architect (approval) + Antigravity (merge) |
| 1b   | Sync from `main` and apply Drizzle migration `0041_p2_wp05_payment_cutover`; verify post-cutover MD5s                                                                                                                                   | Owner + Lovable                            |
| 2    | Unschedule `eatae-pending-expiry` and schedule `expire-stale-pending-payments`, `retry-failed-payment-events`, `purge-payment-event-payloads` via `run_sql`                                                                             | Owner + Lovable                            |
| 3    | Deploy the 8 cutover Edge Functions (`create-checkout`, `get-payment-status`, `get-purchase-receipt`, `manage-subscription`, `get-billing-status`, `sync-catalog`, `delete-account`, `payment-webhook`); keep legacy functions deployed | Owner + Lovable                            |
| 4    | Publish frontend from `main` and verify build meta tag                                                                                                                                                                                  | Owner + Lovable                            |
| 5    | Run Sandbox Smoke Test (fresh Menu Pass, Subscription, Refund — legacy 4+6 sandbox rows ignored)                                                                                                                                        | Owner                                      |
| 6    | Clean sandbox rows (`livemode = false`), configure live Stripe portal/webhook, add `STRIPE_SECRET_KEY_LIVE`, `STRIPE_WEBHOOK_SECRET_LIVE`, and set `ENABLED_PAYMENT_ROUTES=stripe:live`                                                 | Owner                                      |

---

## 4. Post-Window PRs & Cleanup

1. **P2-WP07 (`payment-reconcile`):** Scheduled daily cron + lease-guarded admin/user refresh calling `ReconcileProvider` and `apply_payment_event` (post-window, not required for the window).
2. **Legacy Edge Function Retirement PR:** After PR #62 is live and Admin `OffersAndPricesTab` switches from `sync-stripe-price` to `sync-catalog`:
   - Remove `verify-menu-purchase`, `check-subscription`, `customer-portal`, `resume-subscription`, `sync-stripe-price`, and `stripe-webhook` (plus legacy `checkProviderBoundaries` / `checkPriceLiterals` allowlist entries).
3. **Stripe Legacy Destination & Secrets Cleanup:** Disable/delete the legacy Stripe webhook destination (`/functions/v1/stripe-webhook`), and remove custom `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` secrets **only if they do not carry the Lovable badge**.
4. **Sandbox Data Cleanup:** Purge `livemode = false` sandbox rows from `payment_events`, `payments`, `billing_subscriptions`, `payment_customers`, and sandbox `entitlements` before enabling `stripe:live`.
