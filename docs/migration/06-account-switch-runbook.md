# Owner Runbook: Switching Staging & Production to the New Supabase Account

> **Scope:** Moving both **staging** and **production** to two fresh **Free-plan** Supabase projects in **`us-east-2`** under the owner's new Supabase account (`<NEW_STAGING_REF>` replacing the old staging project `vpqgwqbkdxaqtqpewcvf`, and `<NEW_PROD_REF>` for production).
>
> **Safety Rules:**
>
> - **Zero secrets in Git:** Every value below uses placeholders (`<NEW_STAGING_REF>`, `<NEW_PROD_REF>`, `<NEW_STAGING_PUBLISHABLE_KEY>`, etc.). Store real values only in outside-repo files (`chmod 700 secrets/`) or provider dashboards.
> - **Never touch retired Lovable Cloud (`yityvtolpcpbmxqnddan`):** Every deploy and E2E script refuses that ref.
> - **Do not delete `vpqgwqbkdxaqtqpewcvf`** until the new staging project (`<NEW_STAGING_REF>`) passes both `verify-staging-edge.sh` and `staging-e2e.mjs` 100%.
> - **Branch check:** Make sure your local repo is on an up-to-date `migration/integration` checkout (which includes `supabase/seed.production.sql`, `scripts/db/grant-admin.sql`, `scripts/db/backup-pg-dump.sh`, and `scripts/deploy/deploy-db.sh --apply-production-seed`, merged via WP7c `PR #244`).
> - **All variable names below are verified directly against the repository** (`src/vite-env.d.ts`, `src/config/paddle.ts`, `supabase/functions/`, `wrangler.jsonc`, `worker/social-preview/wrangler.toml`, `.github/workflows/*.yml`, `scripts/deploy/*.sh`, `scripts/deploy/vault-cron-setup.sql`, and `tests/e2e/staging-e2e.mjs`).

---

## How to Use This Runbook & Big-Picture Order

**Follow the steps in order from top to bottom. You do NOT edit the Reference Appendix separately** — every dashboard click, file edit, and terminal command is already placed in the exact execution order inside the checklist below. Only open the [Appendix](#appendix--reference-lookup-master-key-value-matrix-all-10-surfaces) if you want to double-check a key name or compare staging vs. production values side by side.

| Stage                 | What You Do                                                                                                                                                                                                                                                                                          | When to Run                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| **1. Phase A**        | **Move Staging to New Supabase Account (`us-east-2`, Free plan)** — provision `<NEW_STAGING_REF>`, load DB/Vault/secrets/Edge Functions, configure Auth + Resend SMTP (**B2**) + Admin role (**B5**), redeploy `eatae-web-staging`, and pass automated verification (`A0` -> `A9`).                  | **Do this now**                   |
| **2. Phase A-Verify** | **Final Staging Checks (`M1` cron jobs, `M2` Paddle subscription lifecycle, `M7` Gemini fallback)** — confirm every background job, subscription state transition, and AI fallback path works on `<NEW_STAGING_REF>`. _(Note: `B2` Resend SMTP and `B5` Admin role are already built into Phase A.)_ | **Do right after Phase A passes** |
| **3. STOP Gate**      | **Cutover Approval Gate** — share Phase A & Phase A-Verify results for External Critic (Claude) cutover approval. Do **not** touch production DNS, live webhooks, or production cron yet.                                                                                                            | **Wait for approval**             |
| **4. Phase B**        | **Create Production Project (`us-east-2`, Free plan) & Cut Over `eatae.xyz`** — provision `<NEW_PROD_REF>` and execute the single gated production cutover (`worker/HOSTING-AND-DNS.md` Sections 3–4; Section 5 only if rollback is needed).                                                         | **Only after approval**           |

---

## Phase A — Move Staging to New Supabase Account (`<NEW_STAGING_REF>`)

Execute **A0 -> A9** top to bottom in one terminal session. Every required value is inline — no jumping to the appendix.

### Step A0 `[Terminal]` — Export Shell Variables Once

Run this right after creating `<NEW_STAGING_REF>` in Step A1 (keep this terminal open so every command in A2–A8 copy-pastes cleanly).

> **Database URI Reminder:** Copy the exact **Session Pooler IPv4 URI (port `5432`)** from **Supabase Dashboard -> Connect**, because the pooler cluster prefix (e.g., `aws-0`, `aws-1`) varies per project. Never use the Transaction Pooler (port `6543`) for migrations, Vault setup, or `pg_dump`.

```bash
export NEW_STAGING_REF="<paste-new-staging-project-ref>"
export NEW_STAGING_PUBLISHABLE_KEY="<paste-sb_publishable_key>"
export NEW_STAGING_DATABASE_URL="postgresql://postgres.${NEW_STAGING_REF}:<STAGING_DB_PW>@aws-<cluster>-us-east-2.pooler.supabase.com:5432/postgres"
export SECRETS_DIR="/Users/shiapeng/Downloads/_eatae/migration-off-lovable/secrets"
export GOOGLE_PLACES_BROWSER_KEY="<paste-google-places-browser-key>"

# Generate two fresh random secrets for staging Vault + Edge Functions (used in A3 and A4):
export STAGING_CRON_SECRET="$(openssl rand -hex 32)"
export STAGING_RECONCILE_SECRET="$(openssl rand -hex 32)"
```

---

### Step A1 `[Supabase Dashboard]` + `[Terminal]` — Create `<NEW_STAGING_REF>` & Switch CLI Account

1. `[Supabase Dashboard]` Sign in to your **new** Supabase account and create a fresh project in **`us-east-2`** on the **Free** plan.
2. `[Supabase Dashboard]` Copy:
   - **Project Ref** (`Settings -> General`)
   - **Publishable key** (`Settings -> API Keys`, `sb_publishable_*`)
   - **Session Pooler URI on port `5432`** (`Connect` modal -> Session pooler)
3. `[Terminal]` Run the `export` block in **Step A0** above with those values, then switch your local Supabase CLI login to the new account:
   ```bash
   supabase logout && supabase login
   ```

---

### Step A2 `[Terminal]` — Deploy Database Schema, Sandbox Seed & Public Base URL

Runs all migrations, applies `supabase/seed.sql` (sandbox Paddle prices only, zero live prices — R10), and sets `app_settings['sharing.public_base_url']`:

```bash
./scripts/deploy/deploy-db.sh \
  --project-ref "$NEW_STAGING_REF" \
  --env staging \
  --db-url "$NEW_STAGING_DATABASE_URL" \
  --apply-seed \
  --public-base-url "https://eatae-web-staging.info-shiapenn.workers.dev"
```

---

### Step A3 `[Terminal]` — Populate Postgres Vault & Confirm All 8 `pg_cron` Jobs Are Disabled

Loads the 4 Vault secrets (`cron_project_url`, `cron_publishable_key`, `cron_secret`, `payment_reconcile_secret`) without printing values and verifies all 8 `pg_cron` jobs exist with `active = false`:

```bash
psql "$NEW_STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -X \
  -v cron_project_url="https://${NEW_STAGING_REF}.supabase.co" \
  -v cron_publishable_key="$NEW_STAGING_PUBLISHABLE_KEY" \
  -v cron_secret="$STAGING_CRON_SECRET" \
  -v payment_reconcile_secret="$STAGING_RECONCILE_SECRET" \
  -f scripts/deploy/vault-cron-setup.sql
```

Confirm output prints `PASS` for all 4 Vault secrets and confirms all 8 `cron.job` rows have `active = false`.

---

### Step A4 `[Edit File]` + `[Terminal]` — Update `$SECRETS_DIR/staging.env`, Push Secrets & Deploy All 24 Edge Functions

1. `[Edit File]` Update your outside-repo `$SECRETS_DIR/staging.env` (`chmod 700 "$SECRETS_DIR"`). Follow these strict formatting rules:
   - **`PAYMENT_LIVEMODE="false"`** — strict parser (`parsePaymentLivemode`): accepts **only** `"true"` or `"false"` (throws on `"sandbox"`, `"0"`, `""`, or unset).
   - **`ENABLED_PAYMENT_ROUTES="paddle:sandbox"`** — exact `<provider>:<environment>` format (never bare `"paddle"`).
   - **`CRON_SECRET`** and **`PAYMENT_RECONCILE_SECRET`** must match the exact `$STAGING_CRON_SECRET` and `$STAGING_RECONCILE_SECRET` values you loaded into Vault in **Step A3**.
   - **`CF_API_TOKEN`** requires **`Account -> Browser Run -> Edit`** (formerly `Browser Rendering -> Edit`) permission on Cloudflare — separate from Workers Scripts deploy permissions — or `export-menu` receives HTTP 401.
   - **Never put `SUPABASE_*` keys** inside `staging.env` (Supabase automatically injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`, and refuses manual `SUPABASE_*` pushes).
   - **Never leave backticks or `<...>` angle brackets** around real values. Never put `PADDLE_*_LIVE` keys on staging.

   ```dotenv
   # --- AI ---
   GEMINI_API_KEY=<STAGING_GEMINI_API_KEY>

   # --- CORS (exact https:// CSV; eatae.xyz / www.eatae.xyz are already hardcoded) ---
   CORS_ALLOWED_ORIGINS=https://eatae-web-staging.info-shiapenn.workers.dev,https://integration-eatae-web-staging.info-shiapenn.workers.dev

   # --- Payments (Staging = Sandbox ONLY) ---
   PAYMENT_LIVEMODE=false
   ENABLED_PAYMENT_ROUTES=paddle:sandbox
   # Leave blank for now; fill in with the new staging test user UUID in Step A7:
   PAYMENT_SANDBOX_USER_IDS=
   PADDLE_API_KEY_SANDBOX=<PADDLE_SANDBOX_API_KEY>
   PADDLE_WEBHOOK_SECRET_SANDBOX=<PADDLE_SANDBOX_WEBHOOK_SECRET>

   # --- Cron & Health (CRON_SECRET & PAYMENT_RECONCILE_SECRET MUST match Vault from Step A3) ---
   CRON_SECRET=<EXACT_STAGING_CRON_SECRET_FROM_A3>
   PAYMENT_RECONCILE_SECRET=<EXACT_STAGING_RECONCILE_SECRET_FROM_A3>
   PAYMENT_HEALTH_SECRET=<FRESH_STAGING_HEALTH_SECRET>

   # --- Email & PDF Export ---
   RESEND_API_KEY=<RESEND_API_KEY>
   CF_ACCOUNT_ID=<CLOUDFLARE_ACCOUNT_ID>
   # Requires Account -> Browser Run -> Edit (formerly Browser Rendering -> Edit), separate from Workers Scripts deploy permissions, or export-menu receives HTTP 401:
   CF_API_TOKEN=<CLOUDFLARE_BROWSER_RENDERING_TOKEN>
   # Optional fallback PDF renderer:
   BROWSERLESS_API_KEY=<BROWSERLESS_API_KEY>
   ```

2. `[Terminal]` Push Edge Function secrets and deploy all 24 functions:
   ```bash
   supabase secrets set --project-ref "$NEW_STAGING_REF" --env-file "$SECRETS_DIR/staging.env"
   ./scripts/deploy/deploy-functions.sh --project-ref "$NEW_STAGING_REF"
   ```
   _(For `supabase secrets set` only: if your installed Supabase CLI version uses `--remote="$NEW_STAGING_REF"` instead of `--project-ref "$NEW_STAGING_REF"`, pass `--remote="$NEW_STAGING_REF"`. `./scripts/deploy/deploy-functions.sh` accepts `--project-ref` and forwards `--remote=` internally.)_

---

### Step A5 `[Supabase Dashboard]` + `[Google Cloud]` + `[B2 Check]` — Auth URLs, Google OAuth & Resend Custom SMTP

1. `[Supabase Dashboard]` (`<NEW_STAGING_REF>` -> **Authentication -> URL Configuration**):
   - **Site URL:** `https://eatae-web-staging.info-shiapenn.workers.dev`
   - **Additional Redirect URLs:**
     - `https://eatae-web-staging.info-shiapenn.workers.dev/**`
     - `https://*-eatae-web-staging.info-shiapenn.workers.dev/**`
     - `http://localhost:8080/**`
2. `[Supabase Dashboard]` (`<NEW_STAGING_REF>` -> **Authentication -> Providers -> Google**):
   - Enable Google provider and enter `<GOOGLE_OAUTH_CLIENT_ID>` and `<GOOGLE_OAUTH_CLIENT_SECRET>`.
3. `[Supabase Dashboard]` (`<NEW_STAGING_REF>` -> **Authentication -> SMTP Settings** — **B2**):
   - Enable **Custom SMTP** with Resend:
     - **Host:** `smtp.resend.com`
     - **Port:** `465`
     - **Username:** `resend`
     - **Password:** `<RESEND_API_KEY>`
     - **Sender email:** `info@eatae.xyz`
     - **Sender name:** `Eatae`
4. `[Google Cloud]` (**Credentials -> OAuth 2.0 Web Client** & **Browser API Key**):
   - **Authorized redirect URIs:** Add `https://<NEW_STAGING_REF>.supabase.co/auth/v1/callback` _(keep old `vpqgwqbkdxaqtqpewcvf` until Step A9)_.
   - **Authorized JavaScript origins:** Confirm `https://eatae-web-staging.info-shiapenn.workers.dev` and `https://integration-eatae-web-staging.info-shiapenn.workers.dev` are listed.
   - **Maps/Places Browser API Key (Website restrictions):** Confirm `https://eatae-web-staging.info-shiapenn.workers.dev/*` and `https://*-eatae-web-staging.info-shiapenn.workers.dev/*` are allowed.
5. `[B2 Check]` Trigger a test signup or password-reset email (via Supabase Auth -> Users -> Invite/Reset, or right after Step A6 on staging) to an **outside email address** (not just `info@eatae.xyz`) and confirm it lands in the inbox with SPF/DKIM pass.

---

### Step A6 `[GitHub]` + `[Terminal]` — Update GitHub Staging Variables & Redeploy `eatae-web-staging`

1. `[GitHub]` Open **Repo Settings -> Secrets and variables -> Actions -> Variables** and update:
   - `STAGING_SUPABASE_URL` -> `https://<NEW_STAGING_REF>.supabase.co`
   - `STAGING_SUPABASE_PUBLISHABLE_KEY` -> `<NEW_STAGING_PUBLISHABLE_KEY>`
2. `[Terminal]` Rebuild `dist/` (leave `VITE_PADDLE_ENV` **unset** so `src/config/paddle.ts` stays in sandbox) and deploy `eatae-web-staging`:
   ```bash
   VITE_SUPABASE_URL="https://${NEW_STAGING_REF}.supabase.co" \
   VITE_SUPABASE_PUBLISHABLE_KEY="$NEW_STAGING_PUBLISHABLE_KEY" \
   VITE_GOOGLE_PLACES_API_KEY="$GOOGLE_PLACES_BROWSER_KEY" \
     bun run build

   bunx wrangler@4 deploy --env staging \
     --var "SUPABASE_FUNCTIONS_URL:https://${NEW_STAGING_REF}.supabase.co/functions/v1" \
     --var "SUPABASE_PUBLISHABLE_KEY:${NEW_STAGING_PUBLISHABLE_KEY}"
   ```

---

### Step A7 `[Paddle Sandbox]` + `[Browser]` + `[Terminal]` + `[B5 Check]` — Webhook, Users, Admin Role & Test User UUID

1. `[Paddle Sandbox]` Open **Developer Tools -> Notifications**:
   - Update the webhook **Destination URL** to:
     `https://<NEW_STAGING_REF>.supabase.co/functions/v1/payment-webhook/paddle-sandbox`
   - Verify the destination's signing secret (`pdl_ntfset_*`) matches `PADDLE_WEBHOOK_SECRET_SANDBOX` in `$SECRETS_DIR/staging.env`. If Paddle regenerated it, update `$SECRETS_DIR/staging.env` and push:
     ```bash
     supabase secrets set --project-ref "$NEW_STAGING_REF" \
       PADDLE_WEBHOOK_SECRET_SANDBOX="<NEW_PADDLE_SANDBOX_WEBHOOK_SECRET>"
     ```
   - Confirm **Checkout -> Checkout Settings -> Default Payment Link** is `https://eatae-web-staging.info-shiapenn.workers.dev/checkout/paddle`.
2. `[Browser]` Open `https://eatae-web-staging.info-shiapenn.workers.dev` and sign up two accounts (this also verifies **B2** if using an outside address for the E2E user):
   - Owner/admin account: `info@eatae.xyz`
   - Staging E2E test account: `<staging-test-email>`
3. `[Terminal]` + `[B5 Check]` Grant `admin` role to `info@eatae.xyz`:
   ```bash
   psql "$NEW_STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -X \
     -v admin_email='info@eatae.xyz' \
     -f scripts/db/grant-admin.sql
   ```
   - `[Browser]` Sign in as `info@eatae.xyz` and open `https://eatae-web-staging.info-shiapenn.workers.dev/admin` — confirm the Admin panel loads (**B5 verified**).
4. `[Supabase Dashboard]` + `[Edit File]` + `[Terminal]` Copy the staging E2E test user's new UUID from `<NEW_STAGING_REF>` -> **Authentication -> Users**, paste it into `PAYMENT_SANDBOX_USER_IDS` in `$SECRETS_DIR/staging.env`, and push:
   ```bash
   export NEW_STAGING_TEST_USER_UUID="<paste-test-user-uuid>"
   supabase secrets set --project-ref "$NEW_STAGING_REF" \
     PAYMENT_SANDBOX_USER_IDS="$NEW_STAGING_TEST_USER_UUID"
   ```

---

### Step A8 `[Terminal]` + `[Browser]` — Full Automated & Manual Staging Verification

1. `[Terminal]` Run the Edge Function + PostgREST security probe (expect **48/48 PASS**):
   ```bash
   SUPABASE_URL="https://${NEW_STAGING_REF}.supabase.co" \
   SUPABASE_PUBLISHABLE_KEY="$NEW_STAGING_PUBLISHABLE_KEY" \
   STAGING_FRONTEND_URL="https://eatae-web-staging.info-shiapenn.workers.dev" \
     ./scripts/deploy/verify-staging-edge.sh
   ```
2. `[Terminal]` Run the automated staging E2E suite (expect **16/17 PASS, 0 FAIL** — the 1 skip is `pdf-export-bytes` on a fresh free-tier test account without Menu Pass or an active subscription):
   ```bash
   STAGING_FRONTEND_URL="https://eatae-web-staging.info-shiapenn.workers.dev" \
   STAGING_SUPABASE_URL="https://${NEW_STAGING_REF}.supabase.co" \
   STAGING_SUPABASE_PUBLISHABLE_KEY="$NEW_STAGING_PUBLISHABLE_KEY" \
   E2E_TEST_EMAIL="<staging-test-email>" \
   E2E_TEST_PASSWORD="<staging-test-password>" \
     bun tests/e2e/staging-e2e.mjs
   ```
3. `[Browser]` Complete the quick manual checks in `tests/e2e/README.md` Step 6 (Google OAuth login, Paddle Sandbox checkout + webhook delivery, feedback email, OG social preview).

---

### Step A9 `[Google Cloud]` + `[Supabase Dashboard]` — Retire Old Staging Project (`vpqgwqbkdxaqtqpewcvf`)

**ONLY run Step A9 after Step A8 passes 100%.**

1. `[Google Cloud]` Remove `https://vpqgwqbkdxaqtqpewcvf.supabase.co/auth/v1/callback` from **OAuth 2.0 Web Client -> Authorized redirect URIs**.
2. `[Supabase Dashboard]` Pause or delete `vpqgwqbkdxaqtqpewcvf` in the old Supabase account.

---

## Phase A-Verify — Final Staging Checks Before Cutover Approval

Run these 3 checks on `<NEW_STAGING_REF>` right after **A8/A9** passes (`B2` Resend SMTP and `B5` Admin role were already verified in **A5** and **A7**).

### Check 1 (`M1`) `[Terminal]` — Verify All 8 `pg_cron` Jobs & Vault-Backed HTTP Calls

Runs a single read-and-invoke check that verifies all 8 scheduled jobs exist with `active = false`, executes all 4 SQL jobs directly, triggers all 4 Vault-backed HTTP Edge jobs (`purge-menu-exports` in safe `dry_run: true` mode, `payment-reconcile`, `cleanup-draft-menus`, `reset-weekly-counters`), sleeps 8 seconds, and inspects `net._http_response` for HTTP `200`:

```bash
psql "$NEW_STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -X <<'SQL'
-- 1. Confirm all 8 pg_cron jobs exist and remain disabled on staging (active = false)
SELECT jobid, jobname, schedule, active
FROM cron.job
ORDER BY jobname;

-- 2. Invoke the 4 SQL-only cron jobs
SELECT purged_count FROM public.purge_deleted_menus();
SELECT public.expire_stale_pending_payments();
SELECT public.retry_failed_payment_events();
SELECT public.purge_payment_event_payloads();

-- 3. Invoke the 4 Vault-backed HTTP cron jobs (uses 60s timeout + Vault secrets)
CREATE TEMP TABLE _m1_requests (job_slug text, req_id bigint);
INSERT INTO _m1_requests VALUES
  ('purge-menu-exports',    public.cron_invoke_edge_function('purge-menu-exports',    '{"dry_run": true}'::jsonb, 'cleanup_code')),
  ('payment-reconcile',     public.cron_invoke_edge_function('payment-reconcile',     '{"limit": 50}'::jsonb,     'payment_reconcile_secret')),
  ('cleanup-draft-menus',   public.cron_invoke_edge_function('cleanup-draft-menus',   '{}'::jsonb,                'cron_secret')),
  ('reset-weekly-counters', public.cron_invoke_edge_function('reset-weekly-counters', '{}'::jsonb,                'cron_secret'));

SELECT pg_sleep(8);

-- 4. Expect status_code = 200 and error_msg IS NULL for all 4 HTTP jobs
SELECT r.job_slug, r.req_id, resp.status_code, resp.error_msg, left(resp.content, 200) AS body_preview
FROM _m1_requests r
LEFT JOIN net._http_response resp ON resp.id = r.req_id
ORDER BY r.job_slug;
SQL
```

**Pass criteria:** 8 rows in `cron.job` (all `active = false`), all 4 SQL calls succeed without error, and all 4 rows in `net._http_response` return `status_code = 200` with `error_msg IS NULL`.

---

### Check 2 (`M2`) `[Browser]` + `[Paddle Sandbox]` — Paddle Sandbox Subscription Lifecycle

Sign in to `https://eatae-web-staging.info-shiapenn.workers.dev` as your staging test user (whose UUID is in `PAYMENT_SANDBOX_USER_IDS`):

1. **Subscribe:** Purchase **Home Chef Monthly** in Paddle Sandbox checkout -> confirm `/account/billing` shows active Home Chef Monthly, updated weekly limits, and a working receipt button.
2. **Change plan:** Upgrade to **Pro Host Monthly** -> confirm `/account/billing` reflects Pro Host Monthly cleanly after webhook processing.
3. **Cancel:** Cancel the subscription from Billing -> confirm the UI transitions cleanly to cancel-scheduled / canceled (no raw provider errors).
4. **Refund:** In **Paddle Sandbox Dashboard**, issue a refund for the sandbox transaction -> confirm `/account/billing` reflects the refunded subscription state cleanly on webhook delivery _(subscription refunds show on `/account/billing`; Menu Pass purchases live on `/account/purchased-menus`)_.

---

### Check 3 (`M7`) `[Browser]` + `[Terminal]` + `[Supabase Dashboard]` — Gemini Fallback, Varied Prompts & Optional PDF Renderer Log Check

1. **Diverse prompts `[Browser]`:** Generate 2–3 varied menus on staging (different guest counts, dietary restrictions/allergies, budgets, and languages) and confirm coherent dishes, full recipes, and zero validation errors.
2. **Force `gemini-helium` fallback once `[Terminal]` + `[Browser]` + `[Supabase Dashboard]`:**
   - Temporarily set `app_settings['generation.model']` to `'gemini-force-fallback-test'` (respects `version = version + 1` required by `validate_setting_mutation`; you can also edit it in `/admin`):
     ```bash
     psql "$NEW_STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -X -c \
       "UPDATE public.app_settings SET value = '\"gemini-force-fallback-test\"'::jsonb, version = version + 1, updated_at = now() WHERE key = 'generation.model';"
     ```
   - Generate 1 menu on staging and confirm it succeeds end-to-end.
   - Verify fallback execution in **Supabase Dashboard -> Edge Functions -> `generate-menu` -> Logs**: look for `ai_fallback_triggered` (`"fallbackModel":"gemini-helium"`) and `ai_generation_completed` (`"effective_model":"gemini-helium"`, `"fallback_used":true`).
   - Confirm the saved menu row persisted cleanly with provenance metadata (`saved_menus.generation_meta` stamps configured `model` and `fallback_model`, while `generate-menu` logs record `effective_model = "gemini-helium"`):
     ```bash
     psql "$NEW_STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -X -c \
       "SELECT id, menu_name, generation_meta->>'model' AS configured_model, generation_meta->>'fallback_model' AS fallback_model, created_at FROM public.saved_menus ORDER BY created_at DESC LIMIT 3;"
     ```
   - **Immediately restore** `generation.model` back to `'gemini-3.5-flash-lite'`:
     ```bash
     psql "$NEW_STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -X -c \
       "UPDATE public.app_settings SET value = '\"gemini-3.5-flash-lite\"'::jsonb, version = version + 1, updated_at = now() WHERE key = 'generation.model';"
     ```
3. _(Optional PDF renderer check)_ Export 1 clean PDF on staging and glance at **Supabase Dashboard -> Edge Functions -> `export-menu` -> Logs** to note whether primary `cloudflare-browser-run` (Cloudflare Browser Rendering) or fallback `browserless` rendered the PDF.

> **STOP HERE -> Share Phase A & Phase A-Verify results for External Critic (Claude) Cutover Approval before starting Phase B.**

---

## Phase B — Provision & Cut Over Production (`<NEW_PROD_REF>`) — AFTER Cutover Approval

**Do NOT start Phase B until External Critic (Claude) approves cutover and you are ready to switch `eatae.xyz`.**

Create the second **Free-plan** Supabase project `<NEW_PROD_REF>` in **`us-east-2`** under the same new Supabase account, then execute `worker/HOSTING-AND-DNS.md` **Sections 3–4 (and Section 5 only if rollback is needed)** in order:

1. **Pre-Cutover Provisioning (`worker/HOSTING-AND-DNS.md` Section 3 — zero DNS changes yet):**
   - Deploy DB with live production config:
     `./scripts/deploy/deploy-db.sh --project-ref "<NEW_PROD_REF>" --env production --db-url "$PROD_DATABASE_URL" --apply-production-seed --public-base-url "https://eatae.xyz"`
   - Populate production Vault (`scripts/deploy/vault-cron-setup.sql`) and confirm all 8 `pg_cron` jobs remain **disabled (`active = false`)** until Cutover Step 5.
   - Set production Edge Function secrets from outside-repo `$SECRETS_DIR/prod.env` and deploy all 24 Edge Functions:
     - `PAYMENT_LIVEMODE="true"` (strict `"true"`/`"false"` parser — B4)
     - `ENABLED_PAYMENT_ROUTES="paddle:live"`
     - `PAYMENT_SANDBOX_USER_IDS=""`
     - `PADDLE_API_KEY_LIVE` & `PADDLE_WEBHOOK_SECRET_LIVE` (omit all `PADDLE_*_SANDBOX` keys)
     - Temporarily set `CORS_ALLOWED_ORIGINS="https://eatae-web.info-shiapenn.workers.dev"` during pre-cutover testing (unset after cutover; `https://eatae.xyz` and `https://www.eatae.xyz` are hardcoded).
   - Configure Production Auth URLs, Google OAuth, **Resend Custom SMTP** + outside-email check (**B2**), sign up `info@eatae.xyz`, and grant admin via `scripts/db/grant-admin.sql` (**B5**).
   - Build `dist/` with `VITE_PADDLE_ENV="production"` and deploy `eatae-web` to `workers.dev` **without** Custom Domains yet (B3), then run full pre-cutover verification.
2. **Owner-Approved Cutover Gate (`worker/HOSTING-AND-DNS.md` Section 4):**
   - Pause old Lovable checkout first (**M5**) -> stop old payment jobs -> take final DB export -> set up Free-plan recurring backups with `./scripts/db/backup-pg-dump.sh --db-url "$PROD_DATABASE_URL" --out-dir /path/outside/repo/backups` (**M6**).
   - **Record the existing pre-cutover Paddle Live webhook destination URL** first (for exact rollback), then point **Paddle Live** webhook destination to:
     `https://<NEW_PROD_REF>.supabase.co/functions/v1/payment-webhook/paddle`
     > **CRITICAL WEBHOOK PATH WARNING:** Live uses `/functions/v1/payment-webhook/paddle` — **NEVER `/paddle-live`**. `parseWebhookPath` in `supabase/functions/payment-webhook/handler.ts` only strips `-sandbox` and treats any other suffix as part of the provider name, silently dropping live webhooks with HTTP 200 `ignored_disabled`.
   - Update `.github/workflows/ops-check.yml` GitHub Repo Variables (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`) and Repo Secret (`PAYMENT_HEALTH_SECRET`).
   - Enable all 8 `pg_cron` jobs on `<NEW_PROD_REF>`.
   - Execute the single gated Cloudflare DNS switch (**B3** — attach `eatae.xyz` as the Worker Custom Domain on `eatae-web`; `www.eatae.xyz` is handled by a Cloudflare Zone Redirect Rule returning `301` to `https://eatae.xyz` at the edge).
   - **Pause checkouts during testing & cleared M4 order:** When production checkouts remain paused via `psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql` during the non-sales testing phase (verified returning HTTP `503` / `no_payment_route_available`), the **M4 live Menu Pass purchase & refund smoke test** stays **OPEN** and is gated before opening public sales below. Whenever executing **M4**, follow the cleared 5-step sequence:
     1. Buy **1 real Menu Pass** on `https://eatae.xyz`.
     2. Confirm `payment_events.status = 'processed'` (`livemode = true`), entitlement unlocked (full recipes accessible), and clean vector PDF download.
     3. Run `psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql` **BEFORE requesting the refund** and confirm a new checkout attempt fails closed.
     4. Request the refund in Paddle Live Dashboard (confirming the Live webhook destination subscribes to `adjustment.created` and `adjustment.updated`).
     5. Close M4 **only when** the refund is approved, recorded in DB, and entitlement is revoked _(pending refund approval is expected — keep M4 open and checkout closed; a pending refund alone is NOT a reason to roll back)_.
   - Disconnect Lovable sync, and merge `migration/integration` into `main`.
3. **Rollback only if needed:** Follow `worker/HOSTING-AND-DNS.md` **Section 5** — **Step 1 pauses new checkouts on `<NEW_PROD_REF>` FIRST** (`psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql`), then detaches Cloudflare Custom Domains, restores the recorded DNS records and exact recorded pre-cutover Paddle Live webhook URL, disables new `pg_cron` jobs, reverts `ops-check.yml`, and re-enables old jobs/checkout (keep old project intact for at least 7 days).
4. **Before Opening Public Sales Gate (Mandatory — Owner Chose Free Plan + Unpaid Gemini During Current Non-Sales Testing Phase):**
   - The owner explicitly chose to remain on the **Supabase Free plan** and **unpaid Google Gemini API** while Eatae stays in the non-sales testing phase (with live checkouts paused via `scripts/db/pause-checkout.sql`).
   - Before opening public paid sales, complete all 7 mandatory items:
     1. Upgrade production Supabase to **Pro** (+ **PITR add-on** if desired; note that Supabase Pro includes automated daily backups, while Point-in-Time Recovery / PITR is a separate paid add-on on top of Pro).
     2. Run a **full restore test** including `auth.users` and grants.
     3. Run an end-to-end **Paddle scheduled downgrade test**.
     4. Enable **Supabase leaked-password protection** in Auth settings.
     5. Switch **Google Gemini to Paid Services** (M7).
     6. Complete **M4 live Menu Pass purchase & refund smoke test** (if still OPEN / deferred during non-sales testing — briefly resume checkout via `scripts/db/resume-checkout.sql`, buy 1 Menu Pass, verify `payment_events.status = 'processed'` with `livemode = true` + entitlement unlocked + clean PDF download, run `scripts/db/pause-checkout.sql` **before** requesting the refund, and confirm refund webhook processed + recorded in DB + entitlement revoked).
     7. Re-open live Paddle checkout for public sales via `psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/resume-checkout.sql` (only after items 1–6 all pass).

---

## Appendix — Reference Lookup: Master Key-Value Matrix (All 10 Surfaces)

> **Reference Only — Do Not Execute Separately:** Every dashboard setting, file edit, and CLI command in these 10 tables is already placed in order inside **Phase A** and **Phase B** above. Use this appendix only as a lookup reference.

### Surface 1: Local Supabase CLI & Shell

| Where / System               | Key / Setting Name                          | Staging Value (Old -> New)                                                                                                                                                                                | Production Value (New)                                                                                                                                                             | Notes / Sensitivity                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local CLI session            | `supabase logout && supabase login`         | Old Supabase account -> New Supabase account                                                                                                                                                              | Same new Supabase account                                                                                                                                                          | Required before `supabase link`, `supabase secrets set`, or `supabase functions deploy`.                                                                                                                                                                                                                                                                                                                     |
| Local shell / deploy scripts | `SUPABASE_PROJECT_REF` (or `--project-ref`) | `vpqgwqbkdxaqtqpewcvf` -> `<NEW_STAGING_REF>`                                                                                                                                                             | `<NEW_PROD_REF>`                                                                                                                                                                   | Non-secret project ref. Used by `scripts/deploy/deploy-db.sh` and `scripts/deploy/deploy-functions.sh`.                                                                                                                                                                                                                                                                                                      |
| Local shell / `psql`         | `DATABASE_URL` (or `--db-url`)              | Old DB URI -> `postgresql://postgres.<NEW_STAGING_REF>:<STAGING_DB_PW>@aws-<cluster>-us-east-2.pooler.supabase.com:5432/postgres` (Session Pooler IPv4) or direct `db.<NEW_STAGING_REF>.supabase.co:5432` | `postgresql://postgres.<NEW_PROD_REF>:<PROD_DB_PW>@aws-<cluster>-us-east-2.pooler.supabase.com:5432/postgres` (Session Pooler IPv4) or direct `db.<NEW_PROD_REF>.supabase.co:5432` | **SECRET.** Copy the exact **Session Pooler URI (port `5432`)** from the **Supabase Dashboard -> Connect** modal because the pooler cluster prefix (e.g., `aws-0`, `aws-1`) varies per project. Use Session Pooler if your machine/network is IPv4-only; use Direct URI (`db.<REF>.supabase.co:5432`) only on IPv6-capable networks. Never use Transaction Pooler (port `6543`) for migrations or `pg_dump`. |
| Local shell (optional)       | `SUPABASE_ACCESS_TOKEN`                     | Old PAT -> `<NEW_ACCOUNT_PAT>` (or unset when using interactive `supabase login`)                                                                                                                         | Same new account PAT                                                                                                                                                               | **SECRET.** Only needed for non-interactive CLI auth; NOT currently read by any `.github/workflows/*.yml` file.                                                                                                                                                                                                                                                                                              |

---

### Surface 2: Outside-Repo Edge Function Secret Files (`secrets/staging.env` & `secrets/prod.env`)

> **Supabase Platform-Injected Keys (`SUPABASE_*`):** Hosted Supabase automatically injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` into every Edge Function runtime per project (and refuses manual `supabase secrets set` for `SUPABASE_`-prefixed names). Payment functions using `resolveSupabaseEnv()` (`supabase/functions/_shared/payments/supabase-env.ts`) and `create-checkout` prefer `SUPABASE_SECRET_KEY` / `SUPABASE_PUBLISHABLE_KEY` when present and fall back to the platform-injected `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ANON_KEY`, while most non-payment Edge Functions read the platform-injected `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ANON_KEY` first (`check-email-status` reads only the platform-injected names, and `generate-menu/index.ts` reads `SUPABASE_ANON_KEY` directly while its imported `_shared/menu-runtime.ts` supports `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` fallback). In all cases, do **not** manually set `SUPABASE_*` keys inside `secrets/staging.env` or `secrets/prod.env` passed to `supabase secrets set --env-file`.

| Where / System                  | Key / Setting Name                            | Staging Value (Old -> New)                                                                                                                                           | Production Value (New)                                                                   | Notes / Sensitivity                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `secrets/*.env` -> Edge secrets | `GEMINI_API_KEY`                              | Same or dedicated staging Gemini API key                                                                                                                             | `<PROD_GEMINI_API_KEY>` (switch to Gemini Paid Services before paid/EEA launch — M7)     | **SECRET.** Used by `generate-menu` (`gemini-3.5-flash-lite` primary, `gemini-helium` fallback).                                                                                                                                                                                                                                                                             |
| `secrets/*.env` -> Edge secrets | `CORS_ALLOWED_ORIGINS`                        | `https://eatae-web-staging.info-shiapenn.workers.dev,https://integration-eatae-web-staging.info-shiapenn.workers.dev` (unchanged unless staging Worker name changes) | Pre-cutover: `https://eatae-web.info-shiapenn.workers.dev` -> Post-cutover: unset / `""` | Non-secret exact `https://` CSV list. `https://eatae.xyz` and `https://www.eatae.xyz` are already hardcoded in `supabase/functions/_shared/cors.ts` `ALLOWED_ORIGINS`.                                                                                                                                                                                                       |
| `secrets/*.env` -> Edge secrets | `PAYMENT_LIVEMODE`                            | `"false"`                                                                                                                                                            | `"true"`                                                                                 | **CRITICAL (B4).** Parsed by `parsePaymentLivemode()` in `supabase/functions/_shared/payments/supabase-env.ts` (used by `create-checkout`, `get-billing-status`, `manage-subscription`, and `payment-reconcile`): accepts only `"true"` or `"false"` (trimmed, case-insensitive) and throws loudly on any other value (`"live"`, `"sandbox"`, `"1"`, `"0"`, `""`, or unset). |
| `secrets/*.env` -> Edge secrets | `ENABLED_PAYMENT_ROUTES`                      | `"paddle:sandbox"`                                                                                                                                                   | `"paddle:live"`                                                                          | **CRITICAL.** Exact `<provider>:<environment>` format checked by `payment-webhook/config.ts` (`isRouteEnabled`) and `create-checkout/handler.ts`. Do **not** use bare `"paddle"`.                                                                                                                                                                                            |
| `secrets/*.env` -> Edge secrets | `PAYMENT_SANDBOX_USER_IDS`                    | Old test UUID -> `<NEW_STAGING_TEST_USER_UUID>`                                                                                                                      | `""` (empty)                                                                             | **Must update after creating the staging test user on `<NEW_STAGING_REF>`** (Auth UUIDs are per-project).                                                                                                                                                                                                                                                                    |
| `secrets/*.env` -> Edge secrets | `PADDLE_API_KEY_SANDBOX`                      | `<PADDLE_SANDBOX_API_KEY>`                                                                                                                                           | Unset / omitted                                                                          | **SECRET.** Required on staging; omitted on production.                                                                                                                                                                                                                                                                                                                      |
| `secrets/*.env` -> Edge secrets | `PADDLE_WEBHOOK_SECRET_SANDBOX`               | Old or regenerated `<PADDLE_SANDBOX_WEBHOOK_SECRET>`                                                                                                                 | Unset / omitted                                                                          | **SECRET.** Verify in Paddle Sandbox after updating webhook URL (Surface 9).                                                                                                                                                                                                                                                                                                 |
| `secrets/*.env` -> Edge secrets | `PADDLE_API_KEY_LIVE`                         | Unset / omitted (never put live keys on staging)                                                                                                                     | `<PADDLE_LIVE_API_KEY>`                                                                  | **SECRET.** Production only. Note weekly expiry reminder in `.github/workflows/ops-check.yml`.                                                                                                                                                                                                                                                                               |
| `secrets/*.env` -> Edge secrets | `PADDLE_WEBHOOK_SECRET_LIVE`                  | Unset / omitted                                                                                                                                                      | `<PADDLE_LIVE_WEBHOOK_SECRET>`                                                           | **SECRET.** Production only; verify after updating Paddle Live webhook destination.                                                                                                                                                                                                                                                                                          |
| `secrets/*.env` -> Edge secrets | `STRIPE_SECRET_KEY_SANDBOX` / `_LIVE`         | Optional (route disabled)                                                                                                                                            | Optional (route disabled)                                                                | **SECRET.** Stripe route is disabled unless explicitly added to `ENABLED_PAYMENT_ROUTES`.                                                                                                                                                                                                                                                                                    |
| `secrets/*.env` -> Edge secrets | `STRIPE_WEBHOOK_SECRET_SANDBOX` / `_LIVE`     | Optional (route disabled)                                                                                                                                            | Optional (route disabled)                                                                | **SECRET.** Stripe route is disabled.                                                                                                                                                                                                                                                                                                                                        |
| `secrets/*.env` -> Edge secrets | `PAYMENT_RECONCILE_SECRET`                    | Generate fresh `<STAGING_RECONCILE_SECRET>`                                                                                                                          | Generate fresh `<PROD_RECONCILE_SECRET>`                                                 | **SECRET.** Must match Vault `payment_reconcile_secret` (Surface 3).                                                                                                                                                                                                                                                                                                         |
| `secrets/*.env` -> Edge secrets | `PAYMENT_HEALTH_SECRET`                       | Generate fresh `<STAGING_HEALTH_SECRET>`                                                                                                                             | Generate fresh `<PROD_HEALTH_SECRET>`                                                    | **SECRET.** Production value must match GitHub Actions `secrets.PAYMENT_HEALTH_SECRET` (`ops-check.yml`).                                                                                                                                                                                                                                                                    |
| `secrets/*.env` -> Edge secrets | `SCHEDULED_CHANGE_WINDOW_MINUTES`             | Optional (omit for default)                                                                                                                                          | Optional (omit for default)                                                              | Non-secret integer (`1..10080`) read by `payment-reconcile`.                                                                                                                                                                                                                                                                                                                 |
| `secrets/*.env` -> Edge secrets | `CRON_SECRET`                                 | Generate fresh `<STAGING_CRON_SECRET>`                                                                                                                               | Generate fresh `<PROD_CRON_SECRET>`                                                      | **SECRET.** Must match Vault `cron_secret` (Surface 3) for `cleanup-draft-menus` and `reset-weekly-counters`.                                                                                                                                                                                                                                                                |
| `secrets/*.env` -> Edge secrets | `RESEND_API_KEY`                              | `<RESEND_API_KEY>`                                                                                                                                                   | `<RESEND_API_KEY>`                                                                       | **SECRET.** Used by `submit-feedback`.                                                                                                                                                                                                                                                                                                                                       |
| `secrets/*.env` -> Edge secrets | `FEEDBACK_NOTIFY_FROM` / `FEEDBACK_NOTIFY_TO` | Optional (defaults: `Eatae Feedback <info@eatae.xyz>` / `info@eatae.xyz`)                                                                                            | Optional (same defaults)                                                                 | Non-secret optional overrides read by `submit-feedback/index.ts`.                                                                                                                                                                                                                                                                                                            |
| `secrets/*.env` -> Edge secrets | `CF_ACCOUNT_ID`                               | `<CLOUDFLARE_ACCOUNT_ID>`                                                                                                                                            | `<CLOUDFLARE_ACCOUNT_ID>`                                                                | Primary PDF renderer (`export-menu` -> Cloudflare Browser Rendering).                                                                                                                                                                                                                                                                                                        |
| `secrets/*.env` -> Edge secrets | `CF_API_TOKEN`                                | `<CLOUDFLARE_BROWSER_RENDERING_TOKEN>`                                                                                                                               | `<CLOUDFLARE_BROWSER_RENDERING_TOKEN>`                                                   | **SECRET.** Cloudflare Browser Run API token (`export-menu`). Requires **`Account -> Browser Run -> Edit`** (formerly `Browser Rendering -> Edit`) permission on Cloudflare — separate from Workers Scripts deploy permissions — or `export-menu` receives HTTP 401.                                                                                                         |
| `secrets/*.env` -> Edge secrets | `BROWSERLESS_API_KEY`                         | `<BROWSERLESS_API_KEY>` (optional fallback)                                                                                                                          | `<BROWSERLESS_API_KEY>` (optional fallback)                                              | **SECRET.** Fallback PDF renderer (`export-menu`).                                                                                                                                                                                                                                                                                                                           |
| `secrets/*.env` -> Edge secrets | `BROWSERLESS_BASE_URL`                        | Optional (omit for default endpoint)                                                                                                                                 | Optional (omit for default endpoint)                                                     | Non-secret fallback renderer URL override (`export-menu`).                                                                                                                                                                                                                                                                                                                   |

---

### Surface 3: Postgres Vault (`scripts/deploy/vault-cron-setup.sql`)

| Where / System             | Key / Setting Name         | Staging Value (Old -> New)                                                            | Production Value (New)                                 | Notes / Sensitivity                                                                                                                                                                                                             |
| -------------------------- | -------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vault.secrets` (Postgres) | `cron_project_url`         | `https://vpqgwqbkdxaqtqpewcvf.supabase.co` -> `https://<NEW_STAGING_REF>.supabase.co` | `https://<NEW_PROD_REF>.supabase.co`                   | Exact `https://` origin without trailing slash.                                                                                                                                                                                 |
| `vault.secrets` (Postgres) | `cron_publishable_key`     | Old staging publishable key -> `<NEW_STAGING_PUBLISHABLE_KEY>`                        | `<NEW_PROD_PUBLISHABLE_KEY>`                           | Sent on `apikey` header by `public.cron_invoke_edge_function` (R8).                                                                                                                                                             |
| `vault.secrets` (Postgres) | `cron_secret`              | `<STAGING_CRON_SECRET>`                                                               | `<PROD_CRON_SECRET>`                                   | **SECRET.** Must match Edge Function `CRON_SECRET`.                                                                                                                                                                             |
| `vault.secrets` (Postgres) | `payment_reconcile_secret` | `<STAGING_RECONCILE_SECRET>`                                                          | `<PROD_RECONCILE_SECRET>`                              | **SECRET.** Must match Edge Function `PAYMENT_RECONCILE_SECRET`.                                                                                                                                                                |
| `cron.job` (8 jobs)        | `active` flag              | Must remain `false` on staging (enforced by `vault-cron-setup.sql`)                   | `false` during pre-cutover -> `true` at cutover Step 5 | 8 jobs: `eatae-menu-purge`, `eatae-export-cleanup`, `expire-stale-pending-payments`, `retry-failed-payment-events`, `purge-payment-event-payloads`, `payment-reconcile-hourly`, `cleanup-draft-menus`, `reset-weekly-counters`. |

---

### Surface 4: Database `app_settings`, `user_roles` & Test-User UUIDs

| Where / System                             | Key / Setting Name                | Staging Value (Old -> New)                                                                  | Production Value (New)                                                                                            | Notes / Sensitivity                                                                                     |
| ------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `public.app_settings`                      | `sharing.public_base_url`         | `"https://eatae-web-staging.info-shiapenn.workers.dev"`                                     | `"https://eatae.xyz"`                                                                                             | Set via `scripts/deploy/deploy-db.sh --public-base-url ...` (respects `version = version + 1` trigger). |
| `public.catalog_prices` / `payment_routes` | Seed file                         | `supabase/seed.sql` (sandbox prices, applied via `deploy-db.sh --env staging --apply-seed`) | `supabase/seed.production.sql` (live prices, applied via `deploy-db.sh --env production --apply-production-seed`) | Enforces R10 sandbox-only staging and live production config.                                           |
| `public.user_roles`                        | `admin` role for `info@eatae.xyz` | Run `scripts/db/grant-admin.sql` **after** `info@eatae.xyz` signs up on `<NEW_STAGING_REF>` | Run `scripts/db/grant-admin.sql` **after** `info@eatae.xyz` signs up on `<NEW_PROD_REF>`                          | Auth UUIDs are unique per project; admin role is DB-backed (`public.user_roles`), not an env var (B5).  |
| Edge secret (linked to DB `auth.users`)    | `PAYMENT_SANDBOX_USER_IDS`        | `<NEW_STAGING_TEST_USER_UUID>` from `<NEW_STAGING_REF>` Auth -> Users                       | `""` (empty)                                                                                                      | Update after signing up the staging E2E/test user on `<NEW_STAGING_REF>`.                               |

---

### Surface 5: GitHub Actions Repository Variables & Secrets (`.github/workflows/`)

> **Verified against `.github/workflows/ci.yml`, `preview-deploy.yml`, and `ops-check.yml`.** Note: `SUPABASE_ACCESS_TOKEN` and `STAGING_SUPABASE_PROJECT_REF` are **not** referenced by any current GitHub workflow (DB and Edge Function deploys run locally via `scripts/deploy/*.sh`).

| Where / System                                   | Key / Setting Name                 | Staging Value (Old -> New)                                                            | Production Value (New)                                | Notes / Sensitivity                                                  |
| ------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| GitHub Repo **Variables** (`preview-deploy.yml`) | `STAGING_SUPABASE_URL`             | `https://vpqgwqbkdxaqtqpewcvf.supabase.co` -> `https://<NEW_STAGING_REF>.supabase.co` | N/A (staging workflow only)                           | Triggers staging SPA build & Worker `--var SUPABASE_FUNCTIONS_URL`.  |
| GitHub Repo **Variables** (`preview-deploy.yml`) | `STAGING_SUPABASE_PUBLISHABLE_KEY` | Old staging key -> `<NEW_STAGING_PUBLISHABLE_KEY>`                                    | N/A                                                   | Public `sb_publishable_*` key for staging build & OG preview Worker. |
| GitHub Repo **Variables** (`preview-deploy.yml`) | `STAGING_GOOGLE_PLACES_API_KEY`    | Keep existing browser key (confirm staging origins allowed)                           | N/A                                                   | Browser key with HTTP-referrer restriction (R14).                    |
| GitHub Repo **Variables** (`preview-deploy.yml`) | `STAGING_SENTRY_DSN`               | Optional (unchanged)                                                                  | N/A                                                   | Optional staging Sentry DSN.                                         |
| GitHub Repo **Variables** (`ops-check.yml`)      | `SUPABASE_URL`                     | N/A (or temporarily staging URL before cutover)                                       | `https://<NEW_PROD_REF>.supabase.co` (set at cutover) | Monitored daily by `ops-check.yml` (`payment-health-check`).         |
| GitHub Repo **Variables** (`ops-check.yml`)      | `SUPABASE_PUBLISHABLE_KEY`         | N/A                                                                                   | `<NEW_PROD_PUBLISHABLE_KEY>` (set at cutover)         | Sent on `apikey` header by `ops-check.yml` (R8).                     |
| GitHub Repo **Secrets** (`preview-deploy.yml`)   | `CLOUDFLARE_API_TOKEN`             | Unchanged (Cloudflare account unchanged)                                              | Same                                                  | **SECRET.** Workers Scripts Edit + Account Settings Read.            |
| GitHub Repo **Secrets** (`preview-deploy.yml`)   | `CLOUDFLARE_ACCOUNT_ID`            | Unchanged                                                                             | Same                                                  | **SECRET.**                                                          |
| GitHub Repo **Secrets** (`ops-check.yml`)        | `PAYMENT_HEALTH_SECRET`            | N/A                                                                                   | `<PROD_HEALTH_SECRET>` (must match prod Edge secret)  | **SECRET.** Sent on `x-health-secret` by `ops-check.yml`.            |

---

### Surface 6: Cloudflare Workers (Staging `eatae-web-staging`, Production `eatae-web`, Optional Standalone `worker/social-preview`)

| Where / System                                                                             | Key / Setting Name                             | Staging Value (Old -> New)                                                                                      | Production Value (New)                                                                      | Notes / Sensitivity                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vite build env (`dist/`)                                                                   | `VITE_SUPABASE_URL`                            | `https://vpqgwqbkdxaqtqpewcvf.supabase.co` -> `https://<NEW_STAGING_REF>.supabase.co`                           | `https://<NEW_PROD_REF>.supabase.co`                                                        | Baked into `dist/` at `bun run build`. Must rebuild & redeploy Worker after changing.                                                                                                                |
| Vite build env (`dist/`)                                                                   | `VITE_SUPABASE_PUBLISHABLE_KEY`                | Old staging key -> `<NEW_STAGING_PUBLISHABLE_KEY>`                                                              | `<NEW_PROD_PUBLISHABLE_KEY>`                                                                | Baked into `dist/`.                                                                                                                                                                                  |
| Vite build env (`dist/`)                                                                   | `VITE_PADDLE_ENV`                              | Unset or `"sandbox"`                                                                                            | `"production"`                                                                              | Switches `PADDLE_CLIENT_ENV`, `PADDLE_LIVEMODE`, and built-in public `PADDLE_LIVE_CLIENT_TOKEN` (`live_*`) atomically in `src/config/paddle.ts` (no `VITE_PADDLE_CLIENT_TOKEN*` var exists in code). |
| Vite build env (`dist/`)                                                                   | `VITE_GOOGLE_PLACES_API_KEY`                   | `<GOOGLE_PLACES_BROWSER_KEY>`                                                                                   | `<GOOGLE_PLACES_BROWSER_KEY>`                                                               | HTTP-referrer restricted; OSMF-compliant Nominatim fallback (offline city filtering + explicit Enter/Search button only; zero keystroke auto-complete — M8).                                         |
| Vite build env (`dist/`)                                                                   | `VITE_SENTRY_DSN`                              | Optional                                                                                                        | Optional (`<PROD_SENTRY_DSN>`)                                                              | Active only in production Vite builds (`import.meta.env.PROD`).                                                                                                                                      |
| Worker runtime vars (`eatae-web-staging` / `eatae-web` & optional `worker/social-preview`) | `SUPABASE_FUNCTIONS_URL`                       | `https://vpqgwqbkdxaqtqpewcvf.supabase.co/functions/v1` -> `https://<NEW_STAGING_REF>.supabase.co/functions/v1` | `https://<NEW_PROD_REF>.supabase.co/functions/v1`                                           | Passed via `wrangler deploy --var` or Cloudflare Worker Variables.                                                                                                                                   |
| Worker runtime vars (`eatae-web-staging` / `eatae-web` & optional `worker/social-preview`) | `SUPABASE_PUBLISHABLE_KEY`                     | Old staging key -> `<NEW_STAGING_PUBLISHABLE_KEY>`                                                              | `<NEW_PROD_PUBLISHABLE_KEY>`                                                                | Sent on `apikey` header for `/menu/:id` crawler OG previews (`worker/social-preview/src/registry.ts`).                                                                                               |
| Worker runtime vars (`wrangler.jsonc` / `worker/social-preview/wrangler.toml`)             | `SITE_URL`, `CANONICAL_HOST`, `REDIRECT_HOSTS` | Staging: `""`, `""`, `""` (already in `wrangler.jsonc` `env.staging`)                                           | Prod: `"https://eatae.xyz"`, `"eatae.xyz"`, `"www.eatae.xyz"` (already in `wrangler.jsonc`) | Note: `worker/social-preview/wrangler.toml` is only deployed if using the Cloudflare Pages fallback; unified `eatae-web` already serves OG previews.                                                 |

---

### Surface 7: Google Cloud Console (OAuth 2.0 Client & Maps/Places Browser Key)

| Where / System                                      | Key / Setting Name                        | Staging Value (Old -> New)                                                                                                                                     | Production Value (New)                                                                                                                                    | Notes / Sensitivity                                                            |
| --------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Google Cloud -> Credentials -> OAuth 2.0 Web Client | **Authorized redirect URIs**              | Add `https://<NEW_STAGING_REF>.supabase.co/auth/v1/callback` (remove `https://vpqgwqbkdxaqtqpewcvf.supabase.co/auth/v1/callback` **after** new staging passes) | Add `https://<NEW_PROD_REF>.supabase.co/auth/v1/callback`                                                                                                 | Keep old Lovable callback untouched until cutover + fallback period completes. |
| Google Cloud -> Credentials -> OAuth 2.0 Web Client | **Authorized JavaScript origins**         | `https://eatae-web-staging.info-shiapenn.workers.dev`, `https://integration-eatae-web-staging.info-shiapenn.workers.dev`                                       | `https://eatae.xyz`, `https://www.eatae.xyz` (temporarily add `https://eatae-web.info-shiapenn.workers.dev` during pre-cutover verification, then remove) | Matches active Cloudflare Worker origins.                                      |
| Google Cloud -> Credentials -> Browser API Key      | **Website restrictions (HTTP referrers)** | `https://eatae-web-staging.info-shiapenn.workers.dev/*`, `https://*-eatae-web-staging.info-shiapenn.workers.dev/*`                                             | `https://eatae.xyz/*`, `https://www.eatae.xyz/*` (plus temporary `https://eatae-web.info-shiapenn.workers.dev/*` before cutover)                          | Restrict APIs to Maps JavaScript API + Places API (R14).                       |

---

### Surface 8: Supabase Auth Dashboard (Both New Projects)

| Where / System                           | Key / Setting Name              | Staging Value (`<NEW_STAGING_REF>`)                                                                                                              | Production Value (`<NEW_PROD_REF>`)                                                                                                                                | Notes / Sensitivity                                                                                                                                                                |
| ---------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth -> URL Configuration                | **Site URL**                    | `https://eatae-web-staging.info-shiapenn.workers.dev`                                                                                            | `https://eatae.xyz`                                                                                                                                                | Controls default OAuth & email confirmation redirect destination.                                                                                                                  |
| Auth -> URL Configuration                | **Additional Redirect URLs**    | `https://eatae-web-staging.info-shiapenn.workers.dev/**`, `https://*-eatae-web-staging.info-shiapenn.workers.dev/**`, `http://localhost:8080/**` | `https://eatae.xyz/**`, `https://www.eatae.xyz/**` (temporarily add `https://eatae-web.info-shiapenn.workers.dev/**` during pre-cutover verification, then remove) | Required for OAuth and email verification redirects.                                                                                                                               |
| Auth -> Providers -> Google              | **Client ID & Client Secret**   | `<GOOGLE_OAUTH_CLIENT_ID>` / `<GOOGLE_OAUTH_CLIENT_SECRET>`                                                                                      | `<GOOGLE_OAUTH_CLIENT_ID>` / `<GOOGLE_OAUTH_CLIENT_SECRET>`                                                                                                        | **SECRET.** Enable Google provider on both new projects.                                                                                                                           |
| Auth -> SMTP Settings (Custom SMTP — B2) | **Enable Custom SMTP (Resend)** | Host: `smtp.resend.com`, Port: `465`, User: `resend`, Password: `<RESEND_API_KEY>`, Sender email: `info@eatae.xyz`, Sender name: `Eatae`         | Host: `smtp.resend.com`, Port: `465`, User: `resend`, Password: `<RESEND_API_KEY>`, Sender email: `info@eatae.xyz`, Sender name: `Eatae`                           | **SECRET (B2).** Default Supabase built-in SMTP only sends to team members and is severely rate-limited. Test signup/reset email to an **outside email address** on both projects! |

---

### Surface 9: Paddle Dashboards (Sandbox & Live)

| Where / System                             | Key / Setting Name          | Staging Value (Paddle Sandbox)                                                                                                                                                | Production Value (Paddle Live)                                                                                         | Notes / Sensitivity                                                                                                                                                                                                                                                                                                |
| ------------------------------------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Paddle -> Developer Tools -> Notifications | **Webhook Destination URL** | `https://vpqgwqbkdxaqtqpewcvf.supabase.co/functions/v1/payment-webhook/paddle-sandbox` -> `https://<NEW_STAGING_REF>.supabase.co/functions/v1/payment-webhook/paddle-sandbox` | Old Lovable URL -> `https://<NEW_PROD_REF>.supabase.co/functions/v1/payment-webhook/paddle` (**Cutover Step 4 only!**) | **CHECK SIGNING SECRET:** Editing an existing destination usually preserves its `pdl_ntfset_*` secret, whereas recreating a destination generates a **new** secret. Always compare the dashboard signing secret against `PADDLE_WEBHOOK_SECRET_SANDBOX` / `PADDLE_WEBHOOK_SECRET_LIVE` immediately after updating! |
| Paddle -> Checkout -> Checkout Settings    | **Default Payment Link**    | `https://eatae-web-staging.info-shiapenn.workers.dev/checkout/paddle`                                                                                                         | `https://eatae.xyz/checkout/paddle`                                                                                    | Required for Paddle checkout overlay / transaction redirect URLs.                                                                                                                                                                                                                                                  |

> **Webhook Path Note:** Sandbox uses `/functions/v1/payment-webhook/paddle-sandbox`, whereas Live uses `/functions/v1/payment-webhook/paddle` (do **not** append a `-live` suffix — `parseWebhookPath` in `supabase/functions/payment-webhook/handler.ts` only strips `-sandbox` and treats any other suffix as part of the provider name, silently dropping live webhooks with HTTP 200 `ignored_disabled`).

---

### Surface 10: Local E2E Test Env Vars (`tests/e2e/staging-e2e.mjs`) & Free-Plan Backups (M6)

| Where / System                                                   | Key / Setting Name                     | Staging Value (Old -> New)                                                            | Production Value (New)                                                  | Notes / Sensitivity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local E2E shell (`tests/e2e/staging-e2e.mjs`)                    | `STAGING_FRONTEND_URL`                 | `https://eatae-web-staging.info-shiapenn.workers.dev`                                 | Never run staging E2E against production (script refuses `eatae.xyz`)   | Exact env var name read at `tests/e2e/staging-e2e.mjs:1222`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Local E2E shell (`tests/e2e/staging-e2e.mjs`)                    | `STAGING_SUPABASE_URL`                 | `https://vpqgwqbkdxaqtqpewcvf.supabase.co` -> `https://<NEW_STAGING_REF>.supabase.co` | N/A                                                                     | Exact env var name read at `tests/e2e/staging-e2e.mjs:1223`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Local E2E shell (`tests/e2e/staging-e2e.mjs`)                    | `STAGING_SUPABASE_PUBLISHABLE_KEY`     | Old staging key -> `<NEW_STAGING_PUBLISHABLE_KEY>`                                    | N/A                                                                     | Exact env var name read at `tests/e2e/staging-e2e.mjs:1225` (also accepts `SUPABASE_PUBLISHABLE_KEY` fallback).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Local E2E shell (`tests/e2e/staging-e2e.mjs`)                    | `E2E_TEST_EMAIL` / `E2E_TEST_PASSWORD` | Test account signed up on `<NEW_STAGING_REF>`                                         | N/A                                                                     | **SECRET.** Must exist as a confirmed user in `<NEW_STAGING_REF>` Auth -> Users.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Local E2E shell (optional)                                       | `E2E_REPORT_JSON` / `E2E_REPORT_MD`    | e.g. `/tmp/eatae-staging-e2e.json` / `/tmp/eatae-staging-e2e.md`                      | N/A                                                                     | Optional report output paths (automatically redacts secrets/emails).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Scheduled production backup (`scripts/db/backup-pg-dump.sh`, M6) | `DATABASE_URL`                         | Optional for staging                                                                  | `$PROD_DATABASE_URL` (Session Pooler IPv4 or Direct URI on port `5432`) | **SECRET (M6).** Supabase Free plan has no automated daily backups (Supabase Pro includes automated daily backups; Point-in-Time Recovery / PITR is a separate paid add-on on top of Pro). Run `./scripts/db/backup-pg-dump.sh --db-url "$PROD_DATABASE_URL" --out-dir /path/outside/repo/backups [--verify-restore-url postgresql://postgres:postgres@127.0.0.1:54322/<scratch_db>]` on a recurring schedule (`--out-dir <dir-outside-repo>` is required for encrypted/private outside-repo storage). The script strictly enforces `localhost`/`127.0.0.1` for `--verify-restore-url`, and `pg_restore` requires the `auth` schema to exist in that local scratch DB (e.g., via `scripts/db-tests/shim.sql` or local Supabase). |
