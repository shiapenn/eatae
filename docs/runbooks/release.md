# Release Runbook

- **Updated:** 2026-12-26
- **Scope:** Merging verified PRs to `main` and deploying database migrations, Edge Functions, and Cloudflare Workers Static Assets frontend releases to staging (`ozvezgyihzpfzalzpyho`) and production (`ntaxnpipasthkvkffdru`).

---

## 1. How Changes Reach Production

- **GitHub `main`:** Merging a PR into `main` is the source of truth, but does **not** automatically deploy production database migrations, Edge Functions, or the production frontend. Only the owner merges PRs, always using a **merge commit** (never force-push, rebase, or squash commits already on `main`).
- **Database migrations (`supabase/migrations/`):** Applied by the owner with `./scripts/deploy/deploy-db.sh`. Write and review reverse SQL **before** applying any destructive or stateful forward migration.
- **Edge Functions (`supabase/functions/`):** Deployed by the owner via Supabase CLI (`supabase functions deploy ... --no-verify-jwt --use-api --jobs 4`) or `./scripts/deploy/deploy-functions.sh`.
- **Frontend (`dist/` + `worker/hosting/`):** Built with production `VITE_*` environment variables and deployed to Cloudflare Workers Static Assets (`eatae-web`) via `bunx wrangler@4 deploy`.

---

## 2. Release Sequence (Owner)

1. **Merge verified PRs only:** Merge only PRs with green CI and verification on the current head SHA. Always use a **merge commit** on `main`, one PR at a time.
2. **Apply database migrations (if `supabase/migrations/` changed):**
   - Always test against staging (`ozvezgyihzpfzalzpyho`) before production (`ntaxnpipasthkvkffdru`).
   ```bash
   ./scripts/deploy/deploy-db.sh \
     --project-ref <ref> \
     --env <staging|production> \
     --db-url "$DATABASE_URL"
   ```
   - Confirm reverse SQL is reviewed before executing forward SQL on production.
   - Take a pre-release backup when shipping significant schema changes:
     ```bash
     ./scripts/db/backup-pg-dump.sh --db-url "$DATABASE_URL" --out-dir /path/outside/repo/backups
     ```
3. **Deploy Edge Functions (if `supabase/functions/` or `supabase/config.toml` changed):**
   - Deploy all functions in parallel:
     ```bash
     supabase functions deploy --remote=<ref> --no-verify-jwt --use-api --jobs 4
     ```
   - Or deploy specific named functions only:
     ```bash
     supabase functions deploy <slug-1> <slug-2> --remote=<ref> --no-verify-jwt --use-api
     ```
   - Alternatively, `./scripts/deploy/deploy-functions.sh --project-ref <ref> [--only <slug>]` validates all 24 function directories before deploying.
4. **Build and deploy frontend (Cloudflare Workers Static Assets):**
   - Build `dist/` with the target environment's `VITE_*` variables and deploy `eatae-web` with Worker runtime vars (`SUPABASE_FUNCTIONS_URL`, `SUPABASE_PUBLISHABLE_KEY`):
     ```bash
     VITE_SUPABASE_URL="https://<PROD_SUPABASE_REF>.supabase.co" \
     VITE_SUPABASE_PUBLISHABLE_KEY="<PROD_SUPABASE_PUBLISHABLE_KEY>" \
     VITE_PADDLE_ENV="production" \
     VITE_GOOGLE_PLACES_API_KEY="<GOOGLE_PLACES_BROWSER_KEY>" \
       bun run build

     bunx wrangler@4 deploy \
       --var "SUPABASE_FUNCTIONS_URL:https://<PROD_SUPABASE_REF>.supabase.co/functions/v1" \
       --var "SUPABASE_PUBLISHABLE_KEY:<PROD_SUPABASE_PUBLISHABLE_KEY>"
     ```
   - For staging preview deploys, pass `--env staging` and staging variables (or use `.github/workflows/preview-deploy.yml`).
5. **Run post-release smoke tests:**
   - [ ] Anonymous routes (`/`, `/pricing`, `/support`, `/legal/*`) return HTTP 200 and `https://www.eatae.xyz` redirects `301` to `https://eatae.xyz`.
   - [ ] Guest, unshared menu: centered "Menu not found" page (no `L-` error reference, no retry).
   - [ ] Guest, shared menu: overview loads cleanly; crawler receives OpenGraph tags.
   - [ ] Signed-in owner: `/menu` loads cleanly, menu generation works, share/unshare toggles guest access cleanly.
   - [ ] Free owner, unpaid menu: PDF export is gated; entitled owner: clean PDF export succeeds.
   - [ ] `payment-health-check` passes with `x-health-secret` and `apikey`.

### Release Batching Guidance

- Ship frontend-only changes independently when they have no backend schema or Edge Function dependency.
- UI that depends on a new SQL migration or Edge Function contract must **not** be deployed before the database migration and Edge Functions are live.

---

## 3. Operational Database Scripts

Run operational SQL and backup scripts against `$DATABASE_URL` with `ON_ERROR_STOP=1`:

| Script                                | Purpose                                                                                                                             |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/db/pause-checkout.sql`       | Idempotently disables all `public.payment_routes` (`P0002` fail-closed on new checkouts) while leaving webhooks and refunds active. |
| `scripts/db/resume-checkout.sql`      | Idempotently re-enables Paddle `public.payment_routes` (keeping Stripe disabled) and verifies `resolve_checkout_route()`.           |
| `scripts/db/grant-admin.sql`          | Idempotently grants `admin` in `public.user_roles` (`-v admin_email='info@eatae.xyz'`) and verifies `public.has_role('admin')`.     |
| `scripts/db/backup-pg-dump.sh`        | Runs a full `pg_dump` backup to an out-of-repo directory (`--out-dir`), with optional local scratch restore verification.           |
| `scripts/deploy/vault-cron-setup.sql` | Upserts the 4 Vault secrets (`cron_project_url`, `cron_publishable_key`, `cron_secret`, `payment_reconcile_secret`) for `pg_cron`.  |

See [`docs/decisions/2026-12-26-post-lovable-migration.md`](../decisions/2026-12-26-post-lovable-migration.md) for the **Before Opening Public Sales** gate required before running `scripts/db/resume-checkout.sql` in production.

---

## 4. Rollback Procedure

- **Pause live checkouts first (for payment or critical backend incidents):**
  ```bash
  psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql
  ```
- **Frontend / Edge Functions:** Revert via a **new PR** against `main` (never force-push or rewrite `main`). Merge with a merge commit, then redeploy the affected Edge Functions (`supabase functions deploy ... --no-verify-jwt --use-api`) and/or rebuild and redeploy the Cloudflare Worker (`bun run build && bunx wrangler@4 deploy --var ...`).
- **Database:** Every forward SQL change must have its own **reverse SQL** written and reviewed before the forward SQL is executed. Execute the reviewed reverse SQL via `psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X` after taking a fresh backup.
- **Full hosting / DNS cutover rollback (during the 7-day retention window through at least 2027-01-02):** Follow the exact inverse sequence in [`worker/HOSTING-AND-DNS.md`](../../worker/HOSTING-AND-DNS.md) Section 5 (pausing checkout first via `scripts/db/pause-checkout.sql`).
