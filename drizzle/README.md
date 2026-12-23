# Archived Legacy Migrations (`drizzle/`)

> **Decision D4 (Confirmed in WP1):** Active database migrations use **Supabase CLI SQL migrations** under [`supabase/migrations/`](../supabase/migrations/). Drizzle migration tooling is retired.

## Structure

| Path                           | Purpose                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------- |
| `archive/supabase-migrations/` | Archived 44 legacy pre-monetization SQL migrations (frozen, never replayed)                         |
| `archive/drizzle-migrations/`  | Archived 62 historical Drizzle SQL migrations (`0000`–`0063`) and `meta/` journal (never replayed)  |
| `archive/unapplied/`           | Archived historical rollback SQL scripts (never replayed)                                           |
| `schema.ts`                    | Legacy Drizzle placeholder (retained until `drizzle.config.ts` and `drizzle-*` deps are removed)    |

## Active Database Workflow (Supabase CLI)

- **Baseline & incremental migrations:** [`supabase/migrations/`](../supabase/migrations/) — starts with the single live-derived baseline `20261223000000_baseline.sql`.
- **Configuration seed (sandbox-enforced):** [`supabase/seed.sql`](../supabase/seed.sql) — idempotent seed for `app_settings`, `option_catalog`, `option_policy_versions`, `payment_providers`, `payment_routes`, and sandbox-only `catalog_prices` (R10).
- **Local reset & verification:**
  ```bash
  supabase db reset
  bash scripts/db/load-config.sh
  psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 -f scripts/db/verify-roles.sql
  ```
- **Schema vs user data (`menu_recipes`):** `public.menu_recipes` stores per-user generated full recipes (`FK -> saved_menus(id) ON DELETE CASCADE`, service-role only) and is **user data**, never configuration; it is excluded from `supabase/seed.sql` (D5).
- **Scheduled jobs (`pg_cron`):** Managed separately in WP4 as an incremental Supabase CLI migration.
