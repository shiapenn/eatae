# Eatae Hosting, Production Cutover & Rollback Plan

> **Live Production Infrastructure (Cutover Completed 2026-12-26 — see [`docs/decisions/2026-12-26-post-lovable-migration.md`](../docs/decisions/2026-12-26-post-lovable-migration.md) & [`docs/runbooks/release.md`](../docs/runbooks/release.md)):**
>
> - **`eatae.xyz` DNS & Hosting:** Active on Cloudflare Workers Static Assets (`eatae-web` in root `wrangler.jsonc`, Custom Domain `eatae.xyz`, `workers_dev: false`). `www.eatae.xyz` redirects `301` to `https://eatae.xyz` via a Cloudflare Zone Redirect Rule at the edge.
> - **Supabase Backend:** Two separate Free-plan projects in **`us-east-2`** — staging (`ozvezgyihzpfzalzpyho`) and production (`ntaxnpipasthkvkffdru`). Free-plan production backups run via `scripts/db/backup-pg-dump.sh` during the non-sales testing phase; before opening public sales, upgrade to Supabase Pro (automated daily backups included; Point-in-Time Recovery / PITR is a separate paid add-on on top of Pro).
> - **Live Checkout & Rollback Retention:** Production checkouts remain paused (`scripts/db/pause-checkout.sql`) until the **Before Opening Public Sales** gate (`docs/decisions/2026-12-26-post-lovable-migration.md`) passes. Retain the retired project (checkout paused, jobs stopped) and `_lovable.eatae.xyz` TXT through at least **2027-01-02**.

---

## 1. Hosting Architecture (Cloudflare — Decision D2)

### Primary: Cloudflare Workers with Static Assets (`wrangler.jsonc` + `worker/hosting/`)

A single Cloudflare Worker (`eatae-web` in root `wrangler.jsonc`) serves the Vite SPA (`dist/`) and handles edge behavior previously provided by Lovable hosting:

| Capability                         | Implementation                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Static assets**                  | Vite build output (`dist/`) served via Cloudflare Workers Static Assets (`assets.directory = "./dist"`). Hashed `/assets/*`, `/fonts/*`, icons, `robots.txt`, and `sitemap.xml` bypass the Worker (`run_worker_first` exclusions) and serve directly from Cloudflare's free asset edge with `public/_headers` applied.                                                                                                                                                    |
| **SPA fallback**                   | `assets.not_found_handling = "single-page-application"` serves `/index.html` (HTTP 200) for client-side routes (`/pricing`, `/support`, `/legal/*`, `/menu`, `/menu/:id`, `/account/*`, `/admin/*`, etc.) while returning HTTP 404 for missing static asset files.                                                                                                                                                                                                        |
| **`www` -> apex & HTTPS redirect** | `worker/hosting/src/redirects.ts` returns `301` from hosts listed in `REDIRECT_HOSTS` (`www.eatae.xyz`) and `http://eatae.xyz` to `https://eatae.xyz`, preserving path and query string (and folding `/user/menus` -> `/menu` in one hop). Because redirects only trigger for `REDIRECT_HOSTS` and `http://` on `CANONICAL_HOST`, `https://eatae-web.info-shiapenn.workers.dev` works cleanly for pre-cutover production verification without redirecting to `eatae.xyz`. |
| **Edge security headers**          | Enforced identically by `public/_headers` (for bypassed static assets) and `worker/hosting/src/headers.ts` (for Worker-handled routes): `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)` (preserves `useGeolocation.ts`).                                             |
| **Private route noindex**          | `X-Robots-Tag: noindex, nofollow` applied on `/menu`, `/menu/*`, `/account`, `/account/*`, `/admin`, `/admin/*`, `/checkout`, `/checkout/*` (matching `public/robots.txt` and `src/config/seo.ts`).                                                                                                                                                                                                                                                                       |
| **Social previews (`/menu/:id`)**  | `worker/hosting/src/index.ts` reuses `worker/social-preview/src/*` (`crawlers.ts`, `registry.ts`, `html.ts`). Allowlisted preview bots on `/menu/<uuid>` receive real `text/html; charset=utf-8` OpenGraph tags fetched from the public `shared-menu` Edge Function using `apikey` (`SUPABASE_PUBLISHABLE_KEY`, never sent as a Bearer JWT for `sb_publishable_*` keys per R8). Humans, non-UUIDs, unshared menus, and backend errors degrade gracefully to the SPA.      |
| **Sitemap**                        | Generated at `predev`/`prebuild` by `scripts/generate-sitemap.ts` into `public/sitemap.xml` (copied to `dist/sitemap.xml`). Contains only public routes (`/`, `/pricing`, `/support`, `/legal/*`).                                                                                                                                                                                                                                                                        |

### Alternative Fallback: Cloudflare Pages + Standalone `worker/social-preview`

If the owner elects to host `dist/` on Cloudflare Pages instead of Workers Static Assets:

- `public/_headers` and `public/_redirects` are already Cloudflare Pages-compatible.
- `worker/social-preview/` can be deployed standalone via `cd worker/social-preview && bun run check && bunx wrangler@4 deploy -c wrangler.toml` (pass `-c wrangler.toml` explicitly so Wrangler does not load root `wrangler.jsonc`; configure `SUPABASE_FUNCTIONS_URL` and `SUPABASE_PUBLISHABLE_KEY` in Worker Variables; see `worker/social-preview/README.md`).
- Configure a Cloudflare Zone Redirect Rule for `www.eatae.xyz` -> `https://eatae.xyz`.

---

## 2. CI, Preview Deploys & Production Client Build Environment

### Workflows (`.github/workflows/`)

- **`ci.yml`**: Runs on `push` and `pull_request` to `main` and `migration/integration`. The `quality` job builds `dist/` (`bun run verify:quality`) and runs Worker bundling (`bun build`), hosting emulation tests (`bun worker/hosting/test/hosting.test.mjs`), and standalone social-preview smoke tests (`cd worker/social-preview && bun run check`).
- **`preview-deploy.yml`**: Builds and uploads a Cloudflare Workers **staging preview version** (`wrangler versions upload --env staging --preview-alias pr-<N>` / `integration`) on same-repo PRs and pushes to `migration/integration`, then runs automated HTTP route + security header smoke checks against the live preview URL. Never touches production `eatae.xyz`. Skips gracefully if Cloudflare/staging variables are not yet configured.
- **`ops-check.yml`**: Runs daily `payment-health-check` against `${{ vars.SUPABASE_URL }}/functions/v1/payment-health-check` (no hardcoded project ref; explicitly refuses retired `yityvtolpcpbmxqnddan`) and weekly Paddle key expiry checks.

### Complete Production Client Build Environment Variables (`vite build`)

Every `VITE_*` variable read by the frontend (`src/vite-env.d.ts`, `src/integrations/supabase/client.ts`, `src/config/paddle.ts`, `src/hooks/useGooglePlaces.ts`, `src/components/LocationInput.tsx`, `src/main.tsx`):

| Build Variable                  | Production Value                                       | Required    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_SUPABASE_URL`             | `https://<PROD_SUPABASE_REF>.supabase.co`              | Yes         | Fresh production Supabase project in `us-east-2`. Never use retired `yityvtolpcpbmxqnddan` or the staging project ref.                                                                                                                                                                                                                                                                                                                                       |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `<PROD_SUPABASE_PUBLISHABLE_KEY>` (`sb_publishable_*`) | Yes         | Public publishable key from Production Supabase -> Project Settings -> API Keys.                                                                                                                                                                                                                                                                                                                                                                             |
| `VITE_PADDLE_ENV`               | `production`                                           | Yes         | Single atomic switch in `src/config/paddle.ts` (defaults/fails closed to `"sandbox"` if unset). Setting `"production"` flips `PADDLE_CLIENT_ENV`, `PADDLE_LIVEMODE = true`, and selects the committed public `PADDLE_LIVE_CLIENT_TOKEN` (`live_*`). **Note:** `src/config/paddle.ts` does **not** read a `VITE_PADDLE_CLIENT_TOKEN*` env var — both public client tokens are compiled in and verified by prefix (`live_` vs `test_`).                        |
| `VITE_GOOGLE_PLACES_API_KEY`    | `<GOOGLE_PLACES_BROWSER_KEY>`                          | Recommended | Browser key restricted by HTTP referrer to `https://eatae.xyz/*` and `https://www.eatae.xyz/*` (plus `https://eatae-web.info-shiapenn.workers.dev/*` during pre-cutover verification). When unset or blocked (e.g., China), `LocationInput.tsx` / `useGooglePlaces.ts` automatically falls back to OSMF-compliant Nominatim fallback (offline bilingual city filtering while typing + explicit Enter/Search button only; zero keystroke auto-complete — M8). |
| `VITE_SENTRY_DSN`               | `<PROD_SENTRY_DSN>`                                    | Optional    | Only active when `import.meta.env.PROD` is true (`src/main.tsx`).                                                                                                                                                                                                                                                                                                                                                                                            |

### Cloudflare Worker Runtime Variables & GitHub Actions Config (Names Only)

| Scope             | Kind     | Name                               | Purpose                                                                                               |
| ----------------- | -------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| GitHub Actions    | Secret   | `CLOUDFLARE_API_TOKEN`             | Cloudflare API token scoped to Workers Scripts Edit + Account Settings Read (staging/preview deploys) |
| GitHub Actions    | Secret   | `CLOUDFLARE_ACCOUNT_ID`            | Cloudflare account ID                                                                                 |
| GitHub Actions    | Secret   | `PAYMENT_HEALTH_SECRET`            | Authenticates `ops-check.yml` (`x-health-secret`)                                                     |
| GitHub Actions    | Variable | `STAGING_SUPABASE_URL`             | Staging Supabase project URL (`https://<NEW_STAGING_REF>.supabase.co`)                                |
| GitHub Actions    | Variable | `STAGING_SUPABASE_PUBLISHABLE_KEY` | Staging Supabase publishable key (`sb_publishable_*`)                                                 |
| GitHub Actions    | Variable | `STAGING_GOOGLE_PLACES_API_KEY`    | Browser Google Places key restricted to staging + production origins                                  |
| GitHub Actions    | Variable | `STAGING_SENTRY_DSN`               | Optional staging Sentry DSN                                                                           |
| GitHub Actions    | Variable | `SUPABASE_URL`                     | Production Supabase project URL for `ops-check.yml` (set at cutover)                                  |
| GitHub Actions    | Variable | `SUPABASE_PUBLISHABLE_KEY`         | Production publishable key sent on `apikey` by `ops-check.yml`                                        |
| Cloudflare Worker | Variable | `SUPABASE_FUNCTIONS_URL`           | `https://<project-ref>.supabase.co/functions/v1` (per environment: `eatae-web-staging` & `eatae-web`) |
| Cloudflare Worker | Variable | `SUPABASE_PUBLISHABLE_KEY`         | Supabase publishable key (`sb_publishable_*`) for `shared-menu` OG previews                           |

---

## 3. Pre-Cutover Production Provisioning & Verification (Zero DNS Changes Yet)

Complete every step below **while `eatae.xyz` is still served by Lovable** so the production backend and Worker are verified end-to-end before touching production DNS or live webhooks.

1. **Provision production Supabase project (`us-east-2`, Free plan):**
   - Create the dedicated production project under the owner's new Supabase account (`<PROD_SUPABASE_REF>`, `us-east-2`).
   - Run database migrations and load production configuration (live Paddle price/route catalog + production `app_settings` from `supabase/seed.production.sql`; prerequisite: companion WP7c `PR #244`, which introduces `supabase/seed.production.sql`, `scripts/db/grant-admin.sql`, `scripts/db/backup-pg-dump.sh`, and `--apply-production-seed`, merges into `migration/integration` before WP7d / cutover execution):
     ```bash
     ./scripts/deploy/deploy-db.sh \
       --project-ref "<PROD_SUPABASE_REF>" \
       --env production \
       --db-url "$PROD_DATABASE_URL" \
       --apply-production-seed \
       --public-base-url "https://eatae.xyz"
     ```
   - Populate the 4 Vault secrets (`cron_project_url`, `cron_publishable_key`, `cron_secret`, `payment_reconcile_secret`) via `scripts/deploy/vault-cron-setup.sql`, confirming all 8 `pg_cron` jobs exist and stay **disabled (`active = false`)** until cutover Step 5.
   - Set all production Edge Function secrets from `secrets/prod.env` (outside the repo):
     - Temporarily set `CORS_ALLOWED_ORIGINS="https://eatae-web.info-shiapenn.workers.dev"` so pre-cutover testing on the `workers.dev` URL succeeds (`https://eatae.xyz` and `https://www.eatae.xyz` are already hardcoded in `supabase/functions/_shared/cors.ts`).
     - Set `PAYMENT_LIVEMODE="true"` (B4: `parsePaymentLivemode` in `supabase/functions/_shared/payments/supabase-env.ts` accepts only `"true"` or `"false"` — trimmed, case-insensitive — and throws loudly on any other value such as `"live"`, `"sandbox"`, `"1"`, `"0"`, `""`, or unset), `ENABLED_PAYMENT_ROUTES="paddle:live"`, `PAYMENT_SANDBOX_USER_IDS=""`.
   - Deploy all 24 Edge Functions:
     ```bash
     ./scripts/deploy/deploy-functions.sh --project-ref "<PROD_SUPABASE_REF>"
     ```
2. **Configure Auth, Resend Custom SMTP (B2), and Admin Role (B5):**
   - In **Production Supabase Dashboard -> Authentication -> URL Configuration**:
     - Site URL: `https://eatae.xyz`
     - Additional Redirect URLs: `https://eatae.xyz/**`, `https://www.eatae.xyz/**`, and temporarily `https://eatae-web.info-shiapenn.workers.dev/**` for pre-cutover verification.
   - In **Google Cloud Console -> OAuth 2.0 Client**: add `https://<PROD_SUPABASE_REF>.supabase.co/auth/v1/callback` to Authorized redirect URIs and `https://eatae-web.info-shiapenn.workers.dev` (temporarily) plus `https://eatae.xyz` / `https://www.eatae.xyz` to Authorized JavaScript origins. Configure Google Client ID + Secret in Production Supabase Auth Providers.
   - In **Production Supabase Dashboard -> Authentication -> SMTP Settings (B2)**: enable **Custom SMTP** with Resend:
     - Host: `smtp.resend.com`
     - Port: `465`
     - Username: `resend`
     - Password: `<RESEND_API_KEY>`
     - Sender email: `info@eatae.xyz`
     - Sender name: `Eatae`
     - **Verify B2:** Trigger a real signup or password-reset email to an **outside email address** (not just `info@eatae.xyz`) and confirm inbox delivery with SPF/DKIM pass before cutover.
   - **Grant production admin role (B5):** Sign up `info@eatae.xyz` on the production project, then grant the `admin` role in `public.user_roles` (using `scripts/db/grant-admin.sql` from companion WP7c `PR #244`):
     ```bash
     psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -v admin_email='info@eatae.xyz' -f scripts/db/grant-admin.sql
     ```
3. **Deploy production Cloudflare Worker `eatae-web` WITHOUT Custom Domains yet (B3):**
   - Keep `routes` **omitted/commented out** and `"workers_dev": true` in root `wrangler.jsonc` for this pre-cutover deploy so Cloudflare does **not** touch `eatae.xyz` DNS yet.
   - Build `dist/` with the production `VITE_*` variables (`VITE_PADDLE_ENV="production"`), then deploy `eatae-web` with production Worker runtime vars:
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
4. **End-to-end pre-cutover verification on `https://eatae-web.info-shiapenn.workers.dev`:**
   - Run Edge Function health check (`payment-health-check` with `x-health-secret` + `apikey`).
   - Verify Google OAuth sign-in, email auth (via Resend Custom SMTP), menu generation (Gemini API), share/unshare, PDF export, feedback email delivery, and admin dashboard access as `info@eatae.xyz`.
   - Do **not** submit a live Paddle checkout yet; verify only that pricing displays the live catalog without errors.

---

## 4. Safe Production Cutover Sequence (Owner-Approved Gate — Fixes B3, B4, M4, M5, M6)

Execute in this exact order once pre-cutover verification (Section 3) passes 100% and the owner gives explicit approval:

1. **Step 1 — Pause checkout on the old Lovable project FIRST (M5):**
   - Before taking any final database export, disable/pause checkout on the old Lovable deployment so **zero** new purchases or subscriptions can be initiated during the export and cutover window.
2. **Step 2 — Stop old payment background jobs & webhooks:**
   - On the old Lovable project, disable payment cron jobs (`payment-reconcile-hourly`, `retry-failed-payment-events`, `expire-stale-pending-payments`, etc.) so two backends never reconcile or mutate the same provider state concurrently.
3. **Step 3 — Take final backup / export & activate Free-plan backup schedule (M6):**
   - Owner takes the final export from the old project (and handles any selective data transfer if needed; per D5, production launches schema + configuration only unless owner elects otherwise). Confirm archive integrity (`pg_restore --list`).
   - Run an initial production backup and schedule regular Free-plan backups using `scripts/db/backup-pg-dump.sh` (introduced by companion WP7c `PR #244`) against `$PROD_DATABASE_URL` with the required `--out-dir <dir-outside-repo>` flag (`--verify-restore-url` is strictly local-only — `localhost` / `127.0.0.1` with Supabase/`auth` schemas present — for verifying restore into a local scratch database per M6):
     ```bash
     ./scripts/db/backup-pg-dump.sh --db-url "$PROD_DATABASE_URL" --out-dir /path/outside/repo/backups [--verify-restore-url postgresql://postgres:postgres@127.0.0.1:54322/<scratch_db>]
     ```
4. **Step 4 — Switch Paddle Live webhook & verify strict payment env vars (B4):**
   - Verify production Edge Function secrets:
     - `PAYMENT_LIVEMODE="true"` (`parsePaymentLivemode` in `supabase/functions/_shared/payments/supabase-env.ts` accepts only `"true"` or `"false"`, trimmed and case-insensitive, and throws loudly on any other value such as `"live"`, `"sandbox"`, `"1"`, `"0"`, `""`, or unset)
     - `ENABLED_PAYMENT_ROUTES="paddle:live"` (exact `<provider>:<environment>` route required by `payment-webhook/config.ts`)
     - `PAYMENT_SANDBOX_USER_IDS=""`
     - `PADDLE_API_KEY_LIVE` and `PADDLE_WEBHOOK_SECRET_LIVE` match Paddle Live
   - Confirm the deployed production frontend was built with `VITE_PADDLE_ENV="production"`.
   - In **Paddle Live Dashboard -> Developer Tools -> Notifications**:
     - **FIRST, record the existing pre-cutover Paddle Live webhook destination URL** (and confirm its current signing secret) in your private migration notes so rollback can restore the exact pre-cutover destination without guesswork.
     - Then update the webhook destination URL to:

     ```text
     https://<PROD_SUPABASE_REF>.supabase.co/functions/v1/payment-webhook/paddle
     ```

     > **Webhook Path Note:** Sandbox uses `/functions/v1/payment-webhook/paddle-sandbox`, whereas Live uses `/functions/v1/payment-webhook/paddle` (do **not** append a `-live` suffix — `parseWebhookPath` in `supabase/functions/payment-webhook/handler.ts` only strips `-sandbox` and treats any other suffix as part of the provider name, silently dropping live webhooks with HTTP 200 `ignored_disabled`).

     (If Paddle generates a new signing secret when updating/recreating the notification destination, immediately update `PADDLE_WEBHOOK_SECRET_LIVE` in production Supabase secrets.)

   - In **Paddle Live Dashboard -> Checkout -> Checkout Settings**: confirm the **Default Payment Link** is set to `https://eatae.xyz/checkout/paddle`.
   - Update GitHub Actions repository variables `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and secret `PAYMENT_HEALTH_SECRET` so `.github/workflows/ops-check.yml` monitors the new production project.
5. **Step 5 — Enable all 8 `pg_cron` jobs on production Supabase and verify all 4 HTTP cron jobs immediately:**
   - First confirm all 4 Vault secrets (`cron_project_url`, `cron_publishable_key`, `cron_secret`, `payment_reconcile_secret`) are populated on `<PROD_SUPABASE_REF>`.
   - Enable the 8 jobs (`UPDATE cron.job SET active = true WHERE jobname IN (...);`) and verify `active = true` for all 8 rows.
   - **Immediate verification (do not wait days for weekly jobs):** Trigger all 4 Vault-backed HTTP cron jobs once immediately via `public.cron_invoke_edge_function(...)` (using `purge-menu-exports` with `dry_run: true`, `payment-reconcile`, `cleanup-draft-menus`, and `reset-weekly-counters`) and confirm HTTP `200` for all 4 requests in `net._http_response` right away:
     ```sql
     SELECT public.cron_invoke_edge_function('purge-menu-exports', '{"dry_run": true}'::jsonb, 'cleanup_code');
     SELECT public.cron_invoke_edge_function('payment-reconcile', '{"limit": 50}'::jsonb, 'payment_reconcile_secret');
     SELECT public.cron_invoke_edge_function('cleanup-draft-menus', '{}'::jsonb, 'cron_secret');
     SELECT public.cron_invoke_edge_function('reset-weekly-counters', '{}'::jsonb, 'cron_secret');

     -- Wait a few seconds, then confirm HTTP 200 for all 4 request IDs:
     SELECT id, status_code, error_msg, created
       FROM net._http_response
      ORDER BY created DESC
      LIMIT 10;
     ```
6. **Step 6 — Single Gated DNS & Custom Domain Switch on Cloudflare (B3):**
   > **CRITICAL (B3 — Cloudflare Custom Domain Constraint):** Cloudflare Workers **Custom Domains CANNOT be created while an existing `CNAME` or `A`/`AAAA` record exists for the same hostname**, and attaching a Custom Domain automatically creates Cloudflare's managed Worker DNS record. Deleting the old records and attaching the Custom Domains is therefore performed as one single gated switch.
   - **6a. Snapshot existing DNS records:** Export/screenshot **every** DNS record in the `eatae.xyz` Cloudflare zone (exact type, name, target/value, TTL, proxy status) and save to the owner's private migration folder for instant rollback. Confirm SSL/TLS is **Full (strict)** and **Always Use HTTPS** is enabled.
   - **6b. Delete existing apex & `www` web records ONLY:** In Cloudflare DNS for `eatae.xyz`, delete the existing `eatae.xyz` (`@`) and `www.eatae.xyz` (`www`) `CNAME`/`A` records pointing to Lovable. **DO NOT touch** any Resend `MX`, `TXT` (SPF/DMARC), or `*_domainkey` DKIM records, and **retain** `_lovable.eatae.xyz` TXT for the >=7-day rollback period (see Section 6).
   - **6c. Attach Cloudflare Custom Domain to `eatae-web` (Live Production Configuration):**
     - **Option A (Wrangler, recommended — keeps Git as source of truth):** Attach `routes` (`{ "pattern": "eatae.xyz", "custom_domain": true }`) and `"workers_dev": false` in root `wrangler.jsonc`, then run `bunx wrangler@4 deploy` with production `--var` values.
     - **Option B (Cloudflare Dashboard):** Go to **Workers & Pages -> `eatae-web` -> Settings -> Domains & Routes -> Add -> Custom Domain**, attach `eatae.xyz`, and disable the `workers.dev` route (`workers_dev: false`).
   - **6d. Add `www` Zone Redirect Rule:** In Cloudflare Dashboard -> `eatae.xyz` -> **Rules -> Redirect Rules**, configure a Single Redirect Rule matching `http.host eq "www.eatae.xyz"` that returns dynamic `301` to `concat("https://eatae.xyz", http.request.uri.path)` with **Preserve query string = On** (`www.eatae.xyz` is handled directly by this Zone Redirect Rule at the edge rather than a second Worker Custom Domain).
   - **6e. Lock down pre-cutover `workers.dev` origin:**
     - Remove `https://eatae-web.info-shiapenn.workers.dev` from production Supabase `CORS_ALLOWED_ORIGINS` (unset `CORS_ALLOWED_ORIGINS` or set empty — `https://eatae.xyz` and `https://www.eatae.xyz` remain allowed via `_shared/cors.ts` `ALLOWED_ORIGINS`).
     - Remove `https://eatae-web.info-shiapenn.workers.dev/**` from Production Supabase Auth Redirect URLs and Google Cloud OAuth/Places restrictions.
   - **6f. Social preview verification (and optional standalone Worker):**
     - With the unified `eatae-web` Worker, `/menu/:id` OpenGraph previews are already built in. (Only if using the alternative Cloudflare Pages fallback, deploy the standalone Worker: `cd worker/social-preview && bunx wrangler@4 deploy -c wrangler.toml`.)
     - Verify crawler OG tags on a shared menu:
       ```bash
       curl -sA "facebookexternalhit/1.1" "https://eatae.xyz/menu/<shared-menu-uuid>" | grep -i 'og:title'
       ```
7. **Step 7 — Post-Cutover Live Smoke Test, Checkout Pause & Refund (M4 — Owner-Approved):**
   - Verify anonymous pages (`/`, `/pricing`, `/support`, `/legal/*`), `https://www.eatae.xyz` -> `https://eatae.xyz` 301 redirect, Google OAuth, email login, menu generation, share/unshare, and Resend feedback email on `https://eatae.xyz`.
   - **Live payment smoke test (M4 — cleared 5-step sequence):**
     1. Buy **1 real Menu Pass** on `https://eatae.xyz`.
     2. Confirm Paddle Live delivers the webhook to `/functions/v1/payment-webhook/paddle` with **`payment_events.status = 'processed'`** (`livemode = true`), **entitlement unlocked** (full recipes unlocked), and **clean vector PDF downloads**.
     3. Run `scripts/db/pause-checkout.sql` on production **BEFORE requesting the refund** and confirm a new checkout attempt is refused (`P0002` / `no_payment_route_available`):
        ```bash
        psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql
        ```
        _(Disables `public.payment_routes` only, leaving `payment_providers`, `catalog_prices`, and `ENABLED_PAYMENT_ROUTES` untouched so existing webhooks, refunds, `get-billing-status`, and `manage-subscription` continue working cleanly while all new checkouts stay closed during the non-sales testing phase.)_
     4. Request the refund in **Paddle Live Dashboard** (confirm the Live webhook destination subscribes to `adjustment.created` and `adjustment.updated`).
     5. Close M4 **only when** the refund is approved, recorded in DB (`payments` / `payment_refunds`), and entitlement is revoked _(pending refund approval is expected — keep M4 open and checkout closed; a pending refund alone is NOT a reason to roll back)_.
   - **Re-opening public sales later:**
     - Keep new live checkouts closed until you complete all 7 items in the **Before Opening Public Sales** gate ([`docs/decisions/2026-12-26-post-lovable-migration.md`](../docs/decisions/2026-12-26-post-lovable-migration.md)), then re-enable live Paddle checkout (see [`docs/runbooks/release.md`](../docs/runbooks/release.md)):
       ```bash
       psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/resume-checkout.sql
       ```
8. **Step 8 — Post-Cutover Git Sync Cleanup:**
   - Disconnect Lovable's GitHub sync from `shiapenn/eatae`, then owner merges `migration/integration` into `main`.
   - Keep the old Lovable project intact (checkout paused, jobs disabled) for **>=7 days** before retiring it.

---

## 5. Matching Rollback Sequence (Exact Inverse of Steps 4–6 — Fixes B3)

> **Rollback Criteria:** Roll back if **sign-in, menu generation, or payment processing fails** and cannot be fixed quickly. A **pending refund approval alone is NOT a reason to roll back** (keep M4 open and new checkouts closed while waiting for Paddle to approve the refund).

If a blocking issue is discovered after cutover (while the old Lovable project is still intact):

1. **Pause new checkouts on the new production project FIRST:**
   - Before touching DNS or webhooks, disable all `public.payment_routes` on the new production database so zero new purchases can start on the rolling-back backend while webhooks and refunds continue processing cleanly:
     ```bash
     psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql
     ```
2. **Remove Cloudflare Custom Domain from `eatae-web` (inverse of Step 6c):**
   - In **Cloudflare Dashboard -> Workers & Pages -> `eatae-web` -> Settings -> Domains & Routes** (or by removing `routes` from `wrangler.jsonc` and deploying), detach Custom Domain `eatae.xyz` (and any `www.eatae.xyz` Custom Domain if attached). This automatically removes Cloudflare's managed Worker DNS record.
   - Disable the `www.eatae.xyz` Zone Redirect Rule if it conflicts with the fallback origin's routing.
3. **Recreate pre-cutover DNS records pointing back to Lovable (inverse of Step 6b):**
   - Using the DNS snapshot recorded in Step 6a, recreate the exact pre-cutover `eatae.xyz` (`@`) and `www.eatae.xyz` (`www`) `CNAME`/`A` records pointing back to Lovable (e.g., `ibuildeatae.lovable.app`, proxied). Confirm `_lovable.eatae.xyz` TXT and all Resend `MX`/`TXT`/`DKIM` records are still intact.
4. **Restore exact recorded Paddle Live webhook URL & disable new `pg_cron` jobs (inverse of Steps 4–5):**
   - In **Paddle Live Dashboard -> Notifications**, restore the **exact pre-cutover Paddle Live webhook destination URL** recorded in Step 4 (and restore the old signing secret if it changed).
   - Disable all 8 `pg_cron` jobs on the new production Supabase project (`UPDATE cron.job SET active = false WHERE jobname IN (...);`).
5. **Revert or pause `.github/workflows/ops-check.yml` monitoring (inverse of Step 4):**
   - Revert (or clear/pause the schedule for) the GitHub Actions repository variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` and repository secret `PAYMENT_HEALTH_SECRET` that were updated in Cutover Step 4, so scheduled `.github/workflows/ops-check.yml` health checks do not continue monitoring or alerting on the rolled-back new production project.
6. **Re-enable old payment jobs & checkout (inverse of Steps 1–2):**
   - Re-enable the old project's payment background jobs (`payment-reconcile-hourly`, `retry-failed-payment-events`, etc.) and re-enable checkout on the old site.
   - Reconcile any live payment that occurred during the cutover window using the Paddle Live dashboard.

---

## 6. R14 DNS Preservation & Google Places Checklist

### Records to PRESERVE UNTOUCHED (R14 — Resend Email)

> **CRITICAL (R14):** Do **NOT** delete, alter, or proxy any email authentication or routing records used by Resend (`submit-feedback` and Supabase Custom SMTP send from `info@eatae.xyz`).

| Action             | Record Category                                                          | Purpose                            | Verification after cutover                                                                           |
| ------------------ | ------------------------------------------------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **KEEP UNCHANGED** | `MX` records (`eatae.xyz` / bounce subdomain)                            | Resend bounce/inbound routing      | Confirm `dig MX eatae.xyz` matches pre-cutover snapshot; Resend dashboard shows domain **Verified**. |
| **KEEP UNCHANGED** | `TXT` SPF record (e.g. `v=spf1 include:amazonses.com ~all` / Resend SPF) | Outbound sender authorization      | Confirm `dig TXT eatae.xyz` still contains the exact SPF record.                                     |
| **KEEP UNCHANGED** | `CNAME` / `TXT` DKIM records (`*_domainkey.eatae.xyz`)                   | Resend cryptographic email signing | Confirm `dig` for each DKIM host matches snapshot; send a live feedback email & auth email test.     |

### Records to RETAIN During Fallback Period (R14 — Rollback Safety)

| Action                | Type  | Name                 | Value                                             | When to Remove                                                                                                                                                                                                                                                                              |
| --------------------- | ----- | -------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RETAIN (>=7 days)** | `TXT` | `_lovable.eatae.xyz` | Existing `lovable_verify=...` value (do not edit) | Delete **only after** the >=7-day rollback window completes (at least **2027-01-02**), final old-project backups are archived, and the retired project is decommissioned ([`docs/decisions/2026-12-26-post-lovable-migration.md`](../docs/decisions/2026-12-26-post-lovable-migration.md)). |

### Google Places API Key Domain Restriction & Nominatim Fallback (R14, M8)

In **Google Cloud Console -> APIs & Services -> Credentials -> Browser key (`VITE_GOOGLE_PLACES_API_KEY`)**:

1. **Application restrictions:** Select **Websites (HTTP referrers)**.
2. **Website restrictions:**
   - Production: `https://eatae.xyz/*` and `https://www.eatae.xyz/*`
   - Temporary pre-cutover verification: `https://eatae-web.info-shiapenn.workers.dev/*` (remove after DNS cutover)
   - Staging (if sharing key): `https://eatae-web-staging.info-shiapenn.workers.dev/*` and `https://*-eatae-web-staging.info-shiapenn.workers.dev/*`
   - Remove legacy `https://*.lovable.app/*` and `https://*.lovableproject.com/*` referrers **only after** the >=7-day fallback period completes.
3. **API restrictions:** Restrict strictly to **Maps JavaScript API** and **Places API** (and **Places API (New)** if enabled).
4. **Regional resilience (M8 — OSMF-compliant Nominatim fallback):** Keep Nominatim as the automatic client fallback (`src/components/LocationInput.tsx` / `src/hooks/useNominatimSearch.ts` / `src/hooks/useGooglePlaces.ts`) with **offline bilingual city filtering while typing** and **explicit Enter / Search-button submission only** (zero automatic keystroke auto-complete requests, compliant with OSMF Nominatim Usage Policy) so users in regions where Google services are blocked (e.g., China) retain working location search without errors.

---

## 7. Local Emulation & Verification Commands

```bash
# 1. Build frontend + regenerate sitemap + copy public/_headers & public/_redirects to dist/
bun run build

# 2. Bundle hosting worker (verifies Workers ESM compatibility, zero Node-only runtime imports)
bun build worker/hosting/src/index.ts --target=browser --format=esm --outdir=/tmp/eatae-hosting-worker-check

# 3. Run full local emulation & config checks against the real dist/ build output
bun worker/hosting/test/hosting.test.mjs

# 4. Run standalone social-preview bundle & smoke checks
(cd worker/social-preview && bun run check)
```
