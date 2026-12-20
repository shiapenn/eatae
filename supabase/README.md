# Supabase Backend (`supabase/`)

Supabase configuration, Deno Edge Functions, frozen legacy migrations, and idempotent SQL seeds.

## Structure

| Path          | Purpose                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------- |
| `config.toml` | Project ID and per-function `verify_jwt` settings                                        |
| `functions/`  | Deno Edge Functions and shared utilities under `functions/_shared/`                      |
| `migrations/` | Frozen legacy timestamp-prefixed SQL migrations — **do not modify**                      |
| `seeds/`      | Idempotent SQL data seeds (e.g., `01_payment_foundation.sql`) applied outside migrations |

## Edge Function Highlights

- **Menu generation & access:** `generate-menu`, `consume-quota`, `menu-content`, `shared-menu`, `menu-og`, `admin-menu-content`
- **Exports & lifecycle:** `authorize-menu-export`, `export-menu`, `purge-menu-exports`, `cleanup-draft-menus`, `delete-menu-permanently`, `delete-account`, `reset-weekly-counters`
- **Payments & billing:** `create-checkout`, `payment-webhook`, `manage-subscription`, `get-billing-status`, `get-payment-status`, `get-purchase-receipt`, `payment-reconcile`, `payment-health-check`, `sync-catalog`
- **Support & auth:** `submit-feedback`, `check-email-status`

## Local Conventions

- **Edge rules:** Read [`supabase/functions/AGENTS.md`](functions/AGENTS.md) before modifying any Edge Function.
- **Migrations:** New schema migrations belong in [`drizzle/migrations/`](../drizzle/README.md), not `supabase/migrations/`.
- **JWT checks:** Check `config.toml` before changing auth behavior; functions with `verify_jwt = false` verify JWTs, secrets, or signatures inside handler code.
- **Testing:** Run `deno test supabase/functions/` locally. Production Edge Function deploys are batched per release; see [`docs/runbooks/release.md`](../docs/runbooks/release.md).
