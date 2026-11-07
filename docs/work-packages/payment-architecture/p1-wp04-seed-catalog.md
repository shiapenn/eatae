# P1-WP04 — Seed providers, routes, catalog and Menu Pass price

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP01 · **Estimate:** 0.5 days
- **Status:** done
- **Gate type:** both
- **Actor:** Antigravity (authoring), Lovable (data operation via `run_sql`), Owner (Admin UI settings & confirm amounts)

## Goal

Seed providers (disabled), routes and the Stripe catalog at the current price list, and ensure `offers.menu_pass.price_cents` is 499.

## Tasks

- [ ] **No data in migration files (Spike D / P0-WP06 rule).** Seeds for new tables (`payment_providers`, `payment_routes`, `catalog_prices`) live as SQL files outside migration folders in `supabase/seeds/01_payment_foundation.sql` (idempotent `INSERT … ON CONFLICT DO NOTHING`).
  - Hosted: applied by Lovable through the `run_sql` tool in P1-WP05 after the Phase 1 schema migrations.
  - Local / CI (`database-safeguards`): applied explicitly by `scripts/db-tests/run.sh` after `replay.sh` and `seed.ts`.
  - Guard compatibility: `scripts/monetization/checkMigrationNames.ts` (checks `drizzle/migrations/` against `_journal.json`) and `scripts/db-tests/replay.sh` (globs `supabase/migrations/*.sql` and `drizzle/migrations/*.sql`) both ignore `supabase/seeds/`.
- [ ] Providers `stripe` and `paddle` inserted with `enabled = false`, `retired = false`. Only the Owner flips `enabled`, in P3-WP05, through the admin setting.
- [x] **Catalog seeding:**
  - **All 5 Paddle Sandbox Rows seeded in `supabase/seeds/01_payment_foundation.sql` (owner released hold 6 Nov 2026):**
    | Product                                                                                                                                                                                                                                                                                                                                                                                                                | product_key            | cycle    | amount_cents | provider_product_id            | provider_price_id              |
    | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | -------- | ------------ | ------------------------------ | ------------------------------ |
    | Menu Pass                                                                                                                                                                                                                                                                                                                                                                                                              | menu_pass              | one_time | 499          | pro_01m6jj4090tzjcb8f367qyrxzg | pri_01m6jmyx4dzt8jm95ddzf49ete |
    | Home Chef                                                                                                                                                                                                                                                                                                                                                                                                              | subscription.home_chef | monthly  | 999          | pro_01m6jmvmbrdjwpdwf9vc1nzye1 | pri_01m6jn1q648sj4h0r3shh82ywz |
    | Home Chef                                                                                                                                                                                                                                                                                                                                                                                                              | subscription.home_chef | annual   | 9900         | pro_01m6jmvmbrdjwpdwf9vc1nzye1 | pri_01m6jn43je4f4tdzgxwcyrq6rd |
    | Pro Host                                                                                                                                                                                                                                                                                                                                                                                                               | subscription.pro_host  | monthly  | 1999         | pro_01m6jmwrzqca9ex0qdwz5b1wx6 | pri_01m6jn6rfrr23dv49zhf8nhvb0 |
    | Pro Host                                                                                                                                                                                                                                                                                                                                                                                                               | subscription.pro_host  | annual   | 19900        | pro_01m6jmwrzqca9ex0qdwz5b1wx6 | pri_01m6jn84ajzmm2ags5vsrzve52 |
    | _Price discrepancy notice:_ The production application configuration (`src/types/subscription.ts:TIER_CONFIGS`) and `src/__tests__/planPrices.test.ts` define Home Chef as $9.99/month ($99/year) and Pro Host as $19.99/month ($199/year), matching Paddle sandbox. However, older test fixtures and comments reference legacy pricing ($7.99/month and $16.99/month). Complete inventory of legacy price references: |
    1. `src/__tests__/subscriptionRefund.test.ts` (lines 157–158, 182–183, 212, 216, 350–351, 366–367, 467, 470, 481, 485, 496, 512–513, 576, 587, 660 — mock Stripe charges and refunds of 799 cents / $7.99).
    2. `src/__tests__/billingSubscriptionStates.test.tsx` (lines 117, 269 — mock subscription fixtures using `amount_paid_cents: 799`, `money(799)`).
    3. `src/__tests__/billingUiConsistency.test.tsx` (line 199 — negative test checking that hardcoded string `"$7.99/month"` is flagged).
    4. `src/__tests__/savedCopyPlanNumbers.test.ts` (line 32 — negative test row checking that typed number `"$7.99/month"` is flagged).
    5. `src/lib/localeFormat.tsx` (line 39 — example comment `// Whole amounts show no cents ($79), others show two decimals ($7.99)`).
    6. `docs/plans/payment-architecture.md` (lines 444–445 — price comparison table comparing $7.99/$16.99 vs $9.99/$19.99).
    7. `docs/guides/stripe-go-live.md` (line 3 — note: `passed Home Chef monthly USD 7.99, Pro Host annual USD 169 ... before the Nov 4, 2026 change`).
       The five Paddle sandbox rows are active in `supabase/seeds/01_payment_foundation.sql` for execution via `run_sql`.
- [ ] `offers.menu_pass.price_cents` (existing `app_settings` row):
  - In repository code/seeds (`src/data/monetization/launch-defaults.json` and `src/__tests__/fixtures/monetization-seeds.json`), `offers.menu_pass.price_cents` is already `499` with `constraints: {"min": 1, "max": 100000}` (not `read_only`).
  - Per Spike D (P0-WP06 Q3 & Q4), `update_setting` cannot run inside a migration because `public.has_role('admin')` requires `auth.uid() IS NOT NULL` (`drizzle/migrations/0004_phase1_contract_integrity.sql:20-23`, `supabase/migrations/20260916073950_25dc26c6-ef48-453c-b163-16f2efc9a114.sql:14-25`), and migrations must not contain data statements.
  - Furthermore, `service_role`, `authenticated` and `anon` have `UPDATE, DELETE, TRUNCATE` revoked on `public.app_settings` (`0004:1-2`, `0007:2`); direct table updates are only permitted to the table owner (`postgres` in `run_sql`, which fires `BEFORE UPDATE` trigger `validate_setting_mutation()` requiring `version = OLD.version + 1` and `AFTER UPDATE` trigger `audit_setting_change()` appending to `app_settings_history`) or via `public.update_setting` in an authenticated Admin session.
  - **Hosted path:** Owner updates `offers.menu_pass.price_cents` to `499` in the Admin UI (`Admin → Monetization`, which calls `update_setting` with an authenticated admin JWT), or verifies it is already `499`.
- [ ] Confirm each Stripe test price amount matches its catalog row.

## Exit gate

- [ ] Seed script in `supabase/seeds/` is idempotent (runs twice with no change) and applied in `scripts/db-tests/run.sh`
- [ ] Providers disabled; amounts match the price list
- [ ] `offers.menu_pass.price_cents` = 499 verified on hosted; path used recorded

## Manual Lovable actions

- Lovable: apply `supabase/seeds/01_payment_foundation.sql` via the `run_sql` tool in P1-WP05 after the Phase 1 schema migrations (never as a migration).
- Owner: confirm or set `offers.menu_pass.price_cents` = `499` in the Admin UI (`update_setting`).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp04.md
