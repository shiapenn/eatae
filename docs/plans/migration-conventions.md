# Migration, Seed and Settings Conventions

- **Status:** Active
- **Last updated:** 2026-11-05
- **Related:** `docs/plans/payment-architecture.md`, `docs/work-packages/payment-architecture/p0-wp06-table-retirement-question.md`, `scripts/db-tests/AGENTS.md`

---

## 1. Migration Folders, Journal and Guards

The repository contains two active migration directories, one archive directory, and a Drizzle journal that guards active SQL migrations.

### 1.1 Directory structure

| Directory              | File count (as of `0bf983b5`)                  | Purpose and replay behavior                                                                                                                                                                                                                                                                            |
| ---------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `supabase/migrations/` | **44** `.sql` files                            | Earlier timestamp-prefixed migrations (`20260422093341_*.sql` through `20261028150000_shared_menu_clone_privacy.sql`). Replayed first by `scripts/db-tests/replay.sh`. Not tracked in `drizzle/migrations/meta/_journal.json`.                                                                         |
| `drizzle/migrations/`  | **35** `.sql` files                            | Numbered active migrations (`0000_fix_rate_limit_conflict_target.sql` through `0034_allow_guided_price_sync.sql`). Replayed second by `scripts/db-tests/replay.sh`. Every file here **must** match an entry in `drizzle/migrations/meta/_journal.json`.                                                |
| `drizzle/unapplied/`   | **1** `.sql` file (`0000_baseline_schema.sql`) | Archived/unapplied SQL snapshot. Never replayed by `replay.sh` and ignored by `checkMigrationNames.ts`.                                                                                                                                                                                                |
| `supabase/seeds/`      | Seed `.sql` files (Phase 1+)                   | Idempotent data seeds (`INSERT … ON CONFLICT DO NOTHING`) for new tables (`payment_providers`, `payment_routes`, `catalog_prices`, etc.). Ignored by `checkMigrationNames.ts` and `replay.sh`; applied explicitly by `scripts/db-tests/run.sh` in CI/local and via Lovable's `run_sql` tool on hosted. |

### 1.2 What `scripts/monetization/checkMigrationNames.ts` enforces

Executed during `bun run verify` (via `monetizationSafeguards.test.ts`) and at the start of `scripts/db-tests/replay.sh`:

1. **Exact journal parity:** Every `.sql` file in `drizzle/migrations/` must have a matching `entries[].tag` (without `.sql`) in `drizzle/migrations/meta/_journal.json`. Any file on disk missing from `_journal.json` fails with `Unjournaled SQL: <file>`. Any tag in `_journal.json` missing its `.sql` file fails with `Missing applied SQL: <file>`.
2. **Unique numeric prefix:** `file.split("_")[0]` must be unique across all `.sql` files in `drizzle/migrations/`. Duplicate prefixes (e.g., two `0035_*.sql` files) fail with `Duplicate active migration number`.

### 1.3 What `scripts/monetization/checkSeeds.ts` enforces

`scripts/monetization/checkSeeds.ts` compares `src/__tests__/fixtures/monetization-seeds.json` against `buildSeeds()` from `scripts/monetization/sourceSeeds.ts` using `isDeepStrictEqual`. `buildSeeds()` combines:

- `USAGE_LIMITS` (`src/data/monetization/usage-limits.json`)
- `launchDefaults` (`src/data/monetization/launch-defaults.json`)
- `getPriceForPlan` (`src/types/subscription.ts`)
- `TRIGGER_MESSAGES`, `COOKING_METHOD_ITEMS`, `PREFERENCE_ITEMS`, and `en.json` / `zh.json` locale strings

If any of those change without regenerating `src/__tests__/fixtures/monetization-seeds.json`, `checkSeeds.ts` throws `Monetization seed drift: review code constants and explicitly regenerate the snapshot.`

---

## 2. How `scripts/db-tests/run.sh` and `replay.sh` Work

### 2.1 `scripts/db-tests/replay.sh`

1. **Hosted safety guard:** Refuses any `DATABASE_URL` matching `*supabase.co*` or `*pooler.supabase*` (exits with code `2`).
2. **Journal check:** Runs `bun run scripts/monetization/checkMigrationNames.ts`.
3. **Clean slate + shim:** Drops schemas `public, auth, storage, extensions, drizzle, t, stage7_backup CASCADE`, recreates `public`, and loads `scripts/db-tests/shim.sql` (which creates disposable `anon`, `authenticated`, `service_role` roles, `auth.uid()`, `auth.jwt()`, `auth.users`, `storage`, `cron`, and helper functions `t.as_user`, `t.as_anon`, `t.as_service`).
4. **Sequential migration replay:** Loops `for f in supabase/migrations/*.sql drizzle/migrations/*.sql` (currently `44 + 35 = 79` files in shell glob order), strips hosted-only extensions (`supabase_vault`, `pg_graphql`, `pg_stat_statements`) and Drizzle `--> statement-breakpoint` markers, and executes each file with `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X`.
5. **Post-replay verification:** Verifies `0019_phase9_saved_menu_lifecycle.sql` objects (`restore_saved_menu`, `purge_deleted_menus`, `menu_lifecycle_guard`).

### 2.2 `scripts/db-tests/run.sh`

1. Validates `DATABASE_URL` (refuses hosted URLs).
2. Calls `bash scripts/db-tests/replay.sh`.
3. Generates SQL seeds from `src/__tests__/fixtures/monetization-seeds.json` via `bun run scripts/db-tests/seed.ts > /tmp/eatae-seed.sql` and applies them with `psql`.
4. _(Phase 1 addition)_ Applies `supabase/seeds/*.sql` when present so new tables (`payment_providers`, `payment_routes`, `catalog_prices`) are populated in disposable-Postgres tests.
5. Runs each SQL test suite in `scripts/db-tests/<suite>.sql` (each wrapped in `BEGIN; ... ROLLBACK;`) and asserts `PASS:` lines with zero errors:
   - `launch-path`
   - `lifecycle`
   - `payment-retention`
   - `billing-settings`
   - `refund-eligibility`
   - `export-credit`
   - `export-cleanup-code`
   - `subscription-entitlement`
   - `subscription-refunds`
   - `billing-rate-limit`
   - `email-status`
   - `recovery-flight`
   - `menu-pass-refund`

---

## 3. Platform Rules for Migrations, Seeds and `app_settings` (Spike D / P0-WP06)

### 3.1 No data statements in migrations

Per Spike D (`P0-WP06`):

- **Q1 (drop or reset tables):** `unverified` — DL4 additive clean-slate is final.
- **Q2 (`cron.unschedule` in a migration):** `unverified` — `P2-WP05` replaces `expire_stale_pending_purchases()` with a no-op in the cutover migration and leaves `cron.unschedule` as an optional cleanup via `run_sql`.
- **Q3 (`update_setting` in a migration):** `no` — requires an authenticated admin (`has_role('admin')`, which needs `auth.uid()`).
- **Q4 (data statements in migrations):** `no` — platform rule: migration files must contain DDL/functions/triggers/RLS/grants only.

### 3.2 `app_settings` and `app_settings_history` grants, triggers and write paths

| Object / Check                                        | Location                                                                             | Behavior                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `public.has_role(check_role text)`                    | `supabase/migrations/20260916073950_25dc26c6-ef48-453c-b163-16f2efc9a114.sql:14-25`  | `SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = check_role)`. Returns `false` whenever `auth.uid()` is `NULL` (migrations, `service_role`, unauthenticated SQL).                                                                                                                                  |
| `public.update_setting(...)`                          | `drizzle/migrations/0004_phase1_contract_integrity.sql:20-23`                        | `SECURITY DEFINER`. First statement: `IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;`. Requires an authenticated admin JWT.                                                                                                                                                                                  |
| Table grants on `public.app_settings`                 | `0001:15-16`, `0004:1`, `0007:2`                                                     | `anon` and `authenticated` have `SELECT` only (`INSERT, UPDATE, DELETE, TRUNCATE` revoked in `0007:2`). `service_role` has `UPDATE, DELETE, TRUNCATE` revoked (`0004:1`), retaining only `SELECT, INSERT`.                                                                                                                                                         |
| Table grants on `public.app_settings_history`         | `0004:2`, `0007:2`                                                                   | `INSERT, UPDATE, DELETE, TRUNCATE` revoked from `anon`, `authenticated`, and `service_role`.                                                                                                                                                                                                                                                                       |
| `BEFORE INSERT OR UPDATE` trigger `settings_contract` | `public.validate_setting_mutation()` (`0034_allow_guided_price_sync.sql:1-21`)       | Calls `validate_setting_value(NEW.key, NEW.value_type, NEW.value, NEW.constraints)`. On `UPDATE`: rejects `read_only: true` keys unless `eatae.guided_sync_keys` matches `subscription.(home_chef\|pro_host).(monthly\|annual)_price_(id\|cents)`, and enforces `NEW.version = OLD.version + 1` (else raises `setting_version_conflict` with `ERRCODE = 'PT409'`). |
| `AFTER UPDATE` trigger `settings_audit`               | `public.audit_setting_change()` (`0001_monetization_phase1_foundations.sql:126-133`) | `SECURITY DEFINER` (owned by table owner). Automatically inserts an audit row into `public.app_settings_history` on every `UPDATE` to `public.app_settings`.                                                                                                                                                                                                       |

**Who can write `app_settings`?**

1. **Updating existing rows** (e.g., `offers.menu_pass.price_cents`, which has `constraints: {"min": 1, "max": 100000}` and is not `read_only`):
   - **Primary path:** Owner in the Admin UI (`Admin → Monetization`), which invokes `public.update_setting` with an authenticated admin JWT.
   - **Fallback privileged path:** Lovable `run_sql` tool (executes as database owner `postgres`, bypassing `service_role` revokes while still firing `validate_setting_mutation()` and `audit_setting_change()`).
2. **Inserting brand-new setting keys** (e.g., Phase 4 `billing.*` keys):
   - Seeded via `supabase/seeds/` executed through `run_sql` (`INSERT INTO public.app_settings ... ON CONFLICT (key) DO NOTHING`), and added to `src/data/monetization/launch-defaults.json` + `src/__tests__/fixtures/monetization-seeds.json` for local/CI seed parity.

### 3.3 Platform migration runner and `run_sql` behavior (Spike D2 answers, 5 Nov 2026)

1. **Git sync never applies migrations:** Pushing or merging `.sql` files to GitHub applies nothing on the hosted database. When the platform's migration tool runs, it re-authors a migration into `drizzle/migrations/NNNN_name.sql`, updates `drizzle/migrations/meta/_journal.json` and the snapshot, regenerates `src/integrations/supabase/types.ts`, and the platform sync commits everything to `main`. `supabase/migrations/` is legacy.
2. **Multi-migration transaction boundary:** Several migrations requested in one run apply in order, each in its own transaction. If the second fails, the first stays applied.
3. **`run_sql` tool semantics:** Available in build mode only; runs as the `postgres` owner; bypasses RLS (`BYPASSRLS`) but **not** table triggers (`settings_contract` and `settings_audit` triggers on `public.app_settings` still run).
4. **Commit scope:** Platform commits cannot be limited to selected files.
5. **Whole pending queue execution (DL14, 5 Nov 2026):** Lovable confirmed that its platform migration tool always creates one new numbered migration, then runs Drizzle Kit, which executes **every** pending journal entry on `main` in order (each in its own transaction; if one fails, earlier ones stay committed and the queue stops). The platform tool does **not** support applying a single migration file in isolation. Therefore, the earlier "apply 0035 alone as a pipeline probe" plan is withdrawn. All pending Phase 1 migrations (`0035` through `0039`) will be applied together in one run triggered by a trailing harmless migration (`COMMENT ON TABLE public.payment_providers IS '...'`).
6. **Pre-apply safety audit:** Because everything on `main` gets applied in one run, every pending migration must be fully inventoried and audited against existing database objects before Lovable runs (no cutover functions, no disruptive ALTERs, strictly increasing `when` timestamps in the past, and zero data statements). Seeds are applied separately via `run_sql` in build mode.

### 3.4 Working Rules Learned from Hosted Applies and Pre-checks (7 Nov 2026)

1. **Pre-check JSON aggregation:** In any Lovable pre-check query, return results as one aggregated `jsonb` object (`SELECT jsonb_build_object(...)`). The Lovable tools collapse duplicate column names across rows when returning tabular results.
2. **Role semantics in verification:** Lovable's `run_sql` tool runs as `postgres` (database owner / superuser, bypassing RLS), while the read tool runs as `supabase_read_only_user`. Privilege and RLS checks must run via `run_sql` with `SET LOCAL ROLE <role>` inside a rolled-back transaction (`BEGIN; SET LOCAL ROLE anon; ... ROLLBACK;`).
3. **Workspace sync branch (`lovable-sync`):** Lovable must be kept on `main`. If its direct push to `main` is rejected (e.g. non-fast-forward push after `main` advances), Lovable pushes to `lovable-sync`. Merge `origin/lovable-sync` into `main` using a **merge commit** (`git merge --no-ff`; never squash or rebase), as Lovable draft tracking relies on preserving original commits.
4. **No unauthorized repairs:** Preview build or type errors must not be repaired by Lovable unless the owner explicitly requests it.
5. **Pre-check hash and ancestry validation:** Hosted pre-checks must compare the SHA-256 hashes of the pending migration and seed files, and require commit `9123cd63` (or current base) as an ancestor rather than matching an exact HEAD SHA.

---

## 4. Complete Inventory of Menu Pass Price (`299` / `2.99` vs `499` / `4.99`)

### 4.1 Already `499` / `$4.99` in production code, seeds and active UI tests

| File                                                         | Lines             | Current value                                                            |
| ------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------------ |
| `src/data/monetization/launch-defaults.json`                 | 28                | `"offers.menu_pass.price_cents": { "value": 499 }`                       |
| `src/__tests__/fixtures/monetization-seeds.json`             | 8625              | `"key": "offers.menu_pass.price_cents", "value": 499`                    |
| `src/hooks/useMonetizationSettings.ts`                       | 149               | `menuPassPriceCents: getNumber("offers.menu_pass.price_cents", 499)`     |
| `src/pages/admin/toolkits/Monetization.tsx`                  | 148               | `Number(settingMap.get("offers.menu_pass.price_cents")?.value ?? 499)`   |
| `src/pages/admin/toolkits/components/OffersAndPricesTab.tsx` | 83                | `Number(settingMap.get("offers.menu_pass.price_cents")?.value ?? 499)`   |
| `supabase/functions/create-checkout/index.ts`                | 183               | `: 499` (fallback when reading `offers.menu_pass.price_cents`)           |
| `supabase/functions/check-subscription/index.ts`             | 207               | `session.amount_total ?? 499`                                            |
| `supabase/functions/verify-menu-purchase/index.ts`           | 176, 232          | `session.amount_total ?? 499`                                            |
| `supabase/functions/_shared/payments/stripe-adapter.ts`      | 46                | `const amountCents = options.amountCents ?? 499;`                        |
| `supabase/functions/_shared/payments/fulfillment.ts`         | 239, 288          | `event.data.amountCents ?? 499`                                          |
| `src/__tests__/paywallModal.test.tsx`                        | 18, 112, 194, 286 | `menuPassPriceCents: 499`, `"$4.99"`                                     |
| `src/__tests__/planPrices.test.ts`                           | 14–15             | `expect(launchDefaults["offers.menu_pass.price_cents"].value).toBe(499)` |

### 4.2 Remaining `299` / `$2.99` occurrences (all in legacy test fixtures or SQL test assertions)

None of the occurrences below are runtime production defaults; they are test literals in existing SQL or unit tests that test arbitrary paid/refunded amounts on legacy `menu_purchases`:

| File                                             | Lines                                         | Usage                                                                                                                                                           |
| ------------------------------------------------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/db-tests/launch-path.sql`               | 162, 166                                      | Test `INSERT INTO public.menu_purchases (..., amount_cents) VALUES (..., 299)`                                                                                  |
| `scripts/db-tests/menu-pass-refund.sql`          | 11, 12, 19, 20, 22, 24, 28                    | Tests cumulative refund cap against a row inserted with `amount_cents = 299`; line 28 outputs `RAISE NOTICE 'PASS: refund amount cannot exceed 299 paid cents'` |
| `src/__tests__/checkoutSessionOwnership.test.ts` | 165, 235                                      | Mock Stripe session `amount_total: 299`, `amount_refunded: 299`                                                                                                 |
| `src/__tests__/lifecycleReconciliation.test.ts`  | 146                                           | Mock Stripe session `amount_total: 299`                                                                                                                         |
| `src/__tests__/paymentWebhook.test.ts`           | 58, 75, 97, 189, 293, 351, 431, 441, 451, 463 | Webhook unit test fixtures (`amount_total: 299`, `for (const cents of [99, 299])`)                                                                              |
| `src/__tests__/phase8Polish.test.tsx`            | 30                                            | Mock translation string `cta: "Unlock Full Recipes ($2.99)"`                                                                                                    |
| `src/__tests__/purchasedMenus.test.ts`           | 19, 68, 80                                    | Unit test fixture `amount_cents: 299` -> `"$2.99"`                                                                                                              |
| `src/__tests__/purchasedMenusFlow.test.tsx`      | 47                                            | Component test fixture `amount_cents: 299`                                                                                                                      |
| `src/__tests__/subscriptionRefund.test.ts`       | 304, 313, 319                                 | Refund test fixture `amount_cents: 299`                                                                                                                         |

---

## 5. Complete Inventory of Subscription Prices (`7.99/79` and `16.99/169` vs `9.99/99` and `19.99/199`)

The production application code (`src/types/subscription.ts:TIER_CONFIGS`) and `src/__tests__/planPrices.test.ts` were updated on 4 Nov 2026 to the current price list:

- **Home Chef:** $9.99 monthly, $99 annual (`999` / `9900` cents)
- **Pro Host:** $19.99 monthly, $199 annual (`1999` / `19900` cents)
- **Menu Pass:** $4.99 one-time (`499` cents)

Paddle Sandbox IDs supplied by the owner match the 9.99/99 and 19.99/199 prices. On 6 Nov 2026, the owner confirmed these are the intended target prices, and released the hold on the four subscription rows. The complete catalog was seeded in `supabase/seeds/01_payment_foundation.sql`.

### 5.1 Historical Occurrences of Superseded Subscription Prices (`7.99`, `79`, `16.99`, `169`)

| File                                               | Lines                                                                                         | Usage / Context                                                                                                   |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `src/__tests__/subscriptionRefund.test.ts`         | 157–158, 182–183, 212, 216, 350–351, 366–367, 467, 470, 481, 485, 496, 512–513, 576, 587, 660 | Test mock Stripe charges and refund calculations using `799` cents ($7.99)                                        |
| `src/__tests__/billingSubscriptionStates.test.tsx` | 117, 269                                                                                      | Test mock subscription state fixtures using `amount_paid_cents: 799` and `money(799)`                             |
| `src/__tests__/billingUiConsistency.test.tsx`      | 199                                                                                           | Negative lint guard test asserting `$7.99/month` hardcoded string is caught by linter                             |
| `src/__tests__/savedCopyPlanNumbers.test.ts`       | 32                                                                                            | Negative health check test asserting `$7.99/month` hardcoded copy is flagged                                      |
| `src/lib/localeFormat.tsx`                         | 39                                                                                            | Code comment example: `// Whole amounts show no cents ($79), others show two decimals ($7.99).`                   |
| `docs/plans/payment-architecture.md`               | 444–445                                                                                       | Architecture plan comparison table comparing legacy $7.99/$16.99 vs proposed $9.99/$19.99                         |
| `docs/guides/stripe-go-live.md`                    | 3                                                                                             | Guide status note: `passed Home Chef monthly USD 7.99, Pro Host annual USD 169 ... before the Nov 4, 2026 change` |

### 5.2 Menu Pass `cycle` Convention

The database constraint `catalog_prices_cycle_check` in `0036_payment_neutral_tables.sql` strictly enforces:

```sql
CONSTRAINT catalog_prices_cycle_check CHECK (
  (product_key = 'menu_pass' AND cycle = 'one_time')
  OR (product_key IN ('subscription.home_chef', 'subscription.pro_host') AND cycle IN ('monthly', 'annual'))
)
```

Therefore, across all migrations, SQL tests, seed files, and adapter code:

- Menu Pass **always** uses `cycle = 'one_time'`.
- Subscription plans use `cycle = 'monthly'` or `cycle = 'annual'`.
- Any external or documentation references to `'none'` or `NULL` must be mapped to `'one_time'` when writing to `catalog_prices`.

---

## 6. How to Name and Register a New Migration

To add a new migration so that `checkMigrationNames.ts`, `replay.sh`, and CI (`database-safeguards`) all pass:

1. **Choose the next sequential 4-digit prefix** in `drizzle/migrations/` after the last entry in `drizzle/migrations/meta/_journal.json` (e.g., `0035_<descriptive_snake_case_name>.sql`, `0036_<descriptive_snake_case_name>.sql`).
2. **Write DDL only** in `drizzle/migrations/00NN_<name>.sql`:
   - No `DROP TABLE`, `DROP COLUMN`, `RENAME`, column type changes, or `NOT NULL` without a default on existing tables.
   - No data manipulation statements (`INSERT`, `UPDATE`, `DELETE`).
   - Do not include `CREATE EXTENSION` for hosted-only extensions unless handled by `replay.sh`.
3. **Register the tag in `drizzle/migrations/meta/_journal.json`:**
   Append an entry to `entries` with:
   - `"idx"`: previous `idx + 1`
   - `"version": "7"`
   - `"when"`: monotonically increasing millisecond timestamp (greater than the previous entry's `when`)
   - `"tag"`: exact filename without `.sql` (e.g., `"0035_payment_providers_probe"`)
   - `"breakpoints": true`
4. **Verify locally before opening a PR:**
   - Run `bun run scripts/monetization/checkMigrationNames.ts` (must print `Migration naming PASS: <N> active SQL files match the applied journal`).
   - Run `bun run verify` to confirm all unit and guard tests pass.
   - Open the PR and wait for the CI `database-safeguards` job to replay all migrations and SQL suites against the disposable Postgres container.
