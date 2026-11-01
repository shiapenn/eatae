# Phase 10 continuation — stopped at Stage 4 checkout gate

Date: 2026-10-30 UTC. Owner accepted Stage 1 at main `4223a51` with three green Actions jobs. Latest local source before this report: `704178d`; new main push/Actions status is not independently available. Lovable handles repository synchronization; no stateful Git commands were run.

## Step 0 — passed

Deployed with existing `verify_jwt=true` plus in-code JWT verification:

```text
2026-10-30T04:25:11Z INFO [GET-PURCHASE-RECEIPT v=phase10-v1] started
2026-10-30T04:25:12Z INFO [DELETE-MENU-PERMANENTLY v=phase10-v1] started
```

Both POST requests without authentication returned:

```json
{ "code": "UNAUTHORIZED_NO_AUTH_HEADER", "message": "Missing authorization header" }
```

HTTP 401. Anonymous legacy JWT also rejected before either handler; OPTIONS preflights returned 200. No receipt lookup or deletion was invoked.

## Stage 2 — implemented and deployed

- Migration tool recorded `drizzle/migrations/0020_phase10_pending_expiry_and_refund_retention.sql`, live journal row 21, timestamp `1793334376853`, SHA-256 `cec3b2bd795b10594e120b72b2c79203723bfeea09d5afe2a55744d587a77b4e`.
- `expire_stale_pending_purchases()` changes only pending rows older than 48 hours, batches at most 1000 with SKIP LOCKED, keeps purchase rows, permits later verified fulfillment. Execution ACL: postgres/service_role only. It was not called on live or scheduled.
- Invoker AFTER UPDATE status trigger shortens only already-deleted menus on refund/dispute to original deleted_at + seven days, never extends a deadline and retains longer protection when another paid purchase exists. No live backfill or purchase status change.
- Catalog SELECT confirmed both definitions, ACL/search_path and installed `purchase_refund_retention` trigger.
- Webhook deployed with phase10-v1; missing-signature POST returned 400 before data access. Live marker at 04:28:27 UTC.
- Tests: 417 unit pass/7 skips, browser 1/1, original replay 47 launch + 43 lifecycle + 16 new retention = 106 assertions, all rollback-only on local PostgreSQL 17.9.

## Stage 3 — implemented and deployed

- Archived only unapplied 0018 phase4, 0019 phase5, 0020 phase5 and 0021 phase7 to `drizzle/unapplied`.
- Archived byte-identical logical 0022 duplicate; active title snapshot/lifecycle files already have their exact live names, 0018/0019 respectively. No journal/snapshot edits or applied-SQL rewrites.
- Added CI naming enforcement: active SQL must correspond exactly to every migration tool journal tag, no duplicate numbers or unjournaled SQL.
- Removed missing payment/export ledger persistence calls. Purchase/session rows support convergent replay; paid rows short-circuit, refunded/disputed rows do not regrant, paid writes condition on pending/failed and failed writes condition on pending only.
- Export renders fresh, as the production missing-ledger behavior already did; renderer/fonts/access/quota/storage code is retained. Admin export history now honestly displays unavailable in both languages instead of querying a nonexistent table.
- Deployed stripe-webhook and export-menu with phase10-v1. Missing-signature/auth probes returned 400/401; live markers captured. Final webhook source hash `06e71ab962740ad66f3a2ecac913479b6273b79be48f1011ef03f5f9419ba2ee`.
- Final Stage 3: 423 unit pass/7 skips, browser 1/1, replay 65 migrations and 103 assertions. Format/lint/seed/naming/high dependency audit pass, automatic preview build OK.
- Guided sync from archived 0021 remains unprovisioned; this stage did not create its absent RPC.

## Stage 4 — migration/readers deployed; stopped before checkout and constants deletion

Inventory SELECT found all eight current test price/product IDs already present in app_settings, non-public refs, version 1. A pure seed-only migration is prohibited by the migration tool's DDL-only contract and would be unnecessary here. Existing values were preserved rather than rewritten.

- Recorded migration: `drizzle/migrations/0021_phase10_settings_only_stripe_billing.sql`, live journal row 22, timestamp `1793334878468`, hash `9b2e246d16c420642355a09783e9ea0a67fafa9a68e80a696e04e82b5fe65bf9`.
- Adds service-only `get_stripe_billing_config()` reading the existing eight settings; missing/malformed values fail closed. No seed overwrite, no live switch.
- Runtime-independent reader builds fresh tier/cycle/price/product maps. create-checkout ignores client price IDs for subscriptions and uses settings; check-subscription maps actual products through settings, not a hardcoded/default paid tier.
- Deployed create-checkout source `f80625829fe8113627a88fe350fc5b52bacaa8bd2702ec30a91efbfcc7db83fe` and check-subscription `864fde4726424fa271c1c571bced4f25025d809ed1be43420191a603e0017bcf`.
- Live logs:

```text
2026-10-30T04:36:26Z INFO [CREATE-CHECKOUT v=phase10-v1] Function started
2026-10-30T04:36:26Z INFO [CREATE-CHECKOUT v=phase10-v1] ERROR - {"message":"No authorization header provided"}
2026-10-30T04:36:27Z INFO [CHECK-SUBSCRIPTION v=phase10-v1] Function started
```

create-checkout without auth returns its existing 500 rejection; check-subscription without auth returns HTTP 200/free/version phase10-v1. No authenticated checkout call occurred. These validation probes do not verify settings read through a signed-in hosted checkout.

Actual-handler synthetic tests prove all four tier/cycle requests use settings and missing settings creates no session; they are not real Stripe browser evidence. Two new test-adapter issues (missing import mock and cross-realm Error identity) were corrected and all tests rerun.

**Final available checks:** 434 unit pass/7 skips, browser 1/1, 44 launch + 43 lifecycle + 16 retention + 4 billing = 107 isolated DB assertions; replay 66 migrations (44 timestamped + 22 journaled). Format, zero-warning src lint, seed parity, migration naming and high dependency audit pass. Local fixtures after rollback: users=0, menus=0, purchases=0. Automatic preview last observed build OK 04:36:50 UTC. Manual project build/typecheck not run because harness-managed; full hosted verify remains unverified.

**Blocking verification:** A real sandbox checkout cannot be opened under the explicit no-checkout-session rule without an authorized existing reusable open session. Legacy Stripe constants remain intentionally in place until the requested real-browser gate passes; they have not been deleted or migrated out of client portal paths. Stage 4 therefore remains incomplete. Stage 5 has not started and no frontend publication occurred.

## GitHub / safety / next authorization

For each Stage 2, Stage 3 and partial Stage 4, the three hosted jobs are unavailable: quality, database safeguards, browser/dependency audit. Stored checks return an empty list for the old accepted 4223a51 commit, not fresh results. Main push completion cannot be independently verified; local automatic commits are not represented as GitHub-main proof.

No checkout sessions, payments, menu/purchase mutations, Storage removals, cleanup schedules or live secrets/settings changes. The two authorized migrations add functions/triggers only. All eight settings remain version 1. No Frost or other live menu/purchase was changed. Build Stamp remains `Eatae · 20261030-phase10-v1`. Stages 6–9 were not started.

Resume requires resolving the checkout prohibition for Stage 4 and the conflicting no-live-write rule versus Stage 5's requested throwaway creation/deletion. Do not manufacture browser evidence or remove constants before approval/verification.
