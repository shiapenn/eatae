# Decisions

| #   | Topic           | Current choice                                                                                                                                                                                                                                                                                                                                                                                       | Status                                                                     |
| --- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| D1  | Supabase        | Two separate Free-plan projects in **`us-east-2`** (staging + production) under the owner's new Supabase account during the current non-sales testing phase; backed up via `scripts/db/backup-pg-dump.sh` + restore check (M6). Before opening public sales, upgrade to Supabase Pro (which includes automated daily backups; Point-in-Time Recovery / PITR is a separate paid add-on on top of Pro) | Confirmed by owner (2026-12-24; updated 2026-12-25)                        |
| D2  | Hosting & DNS   | Cloudflare Workers Static Assets (`eatae-web`); `eatae.xyz` DNS already migrated from Hostinger to Cloudflare; Custom Domain cutover/rollback in `worker/HOSTING-AND-DNS.md` (B3)                                                                                                                                                                                                                    | Confirmed by owner (2026-12-24)                                            |
| D3  | AI              | Gemini API directly (`gemini-3.5-flash-lite` primary, `gemini-helium` fallback, `GEMINI_API_KEY`); currently U.S. testing phase — switch to Gemini Paid Services before EEA/UK/CH or paid launch (M7; see D3 Accepted Risk below)                                                                                                                                                                    | Confirmed by owner (2026-12-24); Accepted Risk — NOT resolved (2026-12-26) |
| D4  | Migration tool  | Supabase CLI SQL migrations under `supabase/migrations/`                                                                                                                                                                                                                                                                                                                                             | Confirmed (WP1, 2026-12-23)                                                |
| D5  | Data            | Schema and configuration only                                                                                                                                                                                                                                                                                                                                                                        | Agreed: all users and data are tests                                       |
| D6  | Branching       | `migration/integration` until cutover (`main` stays synced to Lovable)                                                                                                                                                                                                                                                                                                                               | Confirmed by owner (2026-12-23)                                            |
| D7  | Docs location   | `docs/migration/` in the repository                                                                                                                                                                                                                                                                                                                                                                  | Default                                                                    |
| D8  | Location search | Google Places (`VITE_GOOGLE_PLACES_API_KEY`, HTTP-referrer restricted) as primary; retain OSMF-compliant Nominatim fallback (offline bilingual city filtering while typing + explicit Enter/Search button only; zero keystroke auto-complete) for Google-blocked regions such as China (M8)                                                                                                          | Confirmed by owner (2026-12-24; OSMF compliance 2026-12-25)                |
| D9  | Admin role      | `info@eatae.xyz` granted `admin` in `public.user_roles` via `scripts/db/grant-admin.sql`, not via an environment variable (B5)                                                                                                                                                                                                                                                                       | Confirmed by owner (2026-12-24)                                            |

### D3 — Noted Disagreement (Accepted Risk — NOT resolved)

- **Noted disagreement (Accepted Risk — NOT resolved):** Unpaid Google Gemini API usage on a publicly accessible site conflicts with Google's Gemini API Terms for users in the EEA, Switzerland, and the UK. The owner has explicitly decided to proceed during the current non-sales testing phase (with new live checkouts closed immediately after M4). This remains an open accepted risk until Google Gemini Paid Services is enabled before opening public sales.

## Mandatory Gate: Before Opening Public Sales

The owner explicitly chose to remain on the **Supabase Free plan** and **unpaid Google Gemini API** during the current non-sales testing phase (with live checkouts closed immediately after the M4 live smoke test via `scripts/db/pause-checkout.sql`).

Before opening public paid sales on `eatae.xyz`, all 6 items below MUST be completed:

1. **Upgrade production Supabase to Pro** (+ **PITR add-on** if point-in-time recovery is desired; note that Supabase Pro includes automated daily backups, whereas Point-in-Time Recovery / PITR is a separate paid add-on on top of Pro).
2. **Full database restore test** including `auth.users` and grants (beyond schema-only `public` restore verification).
3. **Paddle scheduled downgrade test** end-to-end (confirming scheduled plan change transitions cleanly across billing period boundaries).
4. **Enable Supabase leaked-password protection** (HaveIBeenPwned check in Supabase Auth settings).
5. **Switch Google Gemini to Paid Services** (required before commercial/paid launch or EEA/UK/CH user traffic — M7).
6. **Re-open live Paddle checkout** by running `psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/resume-checkout.sql`.

## Open questions

- ~~Is Lovable's GitHub sync connected to this repository?~~ **Resolved (2026-12-23, owner):** Yes — Lovable's GitHub sync is connected to `shiapenn/eatae` on branch `main`. All migration work must stay on `migration/*` branches until cutover.
- ~~Is a paid Supabase plan wanted at launch (backups, leaked-password protection)?~~ **Resolved (2026-12-23, owner):** No — keep the Supabase free plan as it is (D1).

## Log

- **2026-12-23 (Owner):** Confirmed Lovable's GitHub sync is connected to `shiapenn/eatae` on branch `main`. Keeps D6 mandatory: never push to `main` until cutover.
- **2026-12-23 (Owner):** Confirmed D1 — keep the Supabase free plan as it is (no paid plan upgrade at launch).
- **2026-12-23 (WP0):** Completed baseline verification, git history secret scan, `.gitignore` hardening, and code-derived inventory (resolves R12).
- **2026-12-23 (Wave 1 — WP1/WP2/WP3):** Merged PRs #233 (WP3 frontend Lovable package/broker removal and native Supabase Google OAuth), #234 (WP2 direct Gemini API with `gemini-3.5-flash-lite` primary, `gemini-helium` fallback, `GEMINI_API_KEY`, `phase10-v15`, and strict `CORS_ALLOWED_ORIGINS` — confirms D3; resolves R11, R13), and #235 (WP1 consolidated Supabase CLI SQL migrations under `supabase/migrations/`, `0063` unsharing fix, view/table grant hardening, and sandbox-by-default seed — confirms D4; resolves R1, R4, R5, R9, R10 DB side).
- **2026-12-23 (Wave 2 — WP4/WP5/WP6):** Merged PRs #238 (WP4 Vault-backed cron jobs for all 6 jobs, `verify_jwt = false` with explicit in-code auth/ownership/entitlement checks, `apikey` support, and 24-function negative tests — resolves R2, R3, R6, R7, R8), #237 (WP5 `SUPABASE_SECRET_KEY`/`SUPABASE_PUBLISHABLE_KEY` adoption and sandbox-by-default `VITE_PADDLE_ENV` — resolves R8, R10 client/edge side), and #236 (WP6 Cloudflare static SPA hosting, CI/preview deploys, social-preview Worker & ops-check cleanup removing old project ref/anon JWT — prepares R14).
- **2026-12-23 (Pre-WP7 tidy-up):** Untracked `.env`, removed `.lovable/**`, anchored root export ignores and added `*.sql.zst`/`supabase/.branches/` in `.gitignore`, updated `.env.example` with WP2/WP4/WP5 variable names (no values), removed stale lint/Prettier ignores, replaced hardcoded old ref in `scripts/verify-edge-deploy.sh` with required `SUPABASE_URL` + refusal guard, `GENERATION_VERSION="phase10-v15"`, and R8 `SUPABASE_PUBLISHABLE_KEY`/`apikey` probing, and neutralized `EATAE_BROWSER_SUPABASE_SESSION_JSON` / `~/.cache/eatae-auth/session.json` in `scripts/monetization/safeguards.ts`.
- **2026-12-24 (Owner — Pre-Cutover Decisions & WP7d):**
  - **D1 / Region & Account (M6):** Confirmed **`us-east-2`** for both staging and production (targeting U.S. market), provisioned as two separate Free-plan projects under the owner's new Supabase account. Free-plan production backups run via `scripts/db/backup-pg-dump.sh` with restore verification during the current non-sales testing phase; before opening public sales, upgrade to Supabase Pro (automated daily backups included; Point-in-Time Recovery / PITR is a separate paid add-on on top of Pro). Added full 10-surface account-switch runbook in `docs/migration/06-account-switch-runbook.md`.
  - **D2 / DNS (B3):** Confirmed `eatae.xyz` DNS is already migrated from Hostinger to Cloudflare. Rewrote `worker/HOSTING-AND-DNS.md` with pre-cutover `workers.dev` verification, M5 checkout-pause-first cutover sequence, single gated Cloudflare DNS delete + Custom Domain attach, M4 post-cutover live Menu Pass purchase + immediate refund smoke test, and exact inverse rollback.
  - **D3 / Gemini Tier (M7):** Confirmed Eatae is currently in U.S. testing phase (not yet a paid service); switch to Gemini Paid Services before opening EEA/UK/CH or paid production launch.
  - **D8 / Location Search (M8):** Keep domain-restricted Google Places (`VITE_GOOGLE_PLACES_API_KEY`) as primary and retain Nominatim as seamless fallback for Google-blocked regions (e.g., China), updated in WP7f to be OSMF Nominatim Usage Policy compliant (offline bilingual city filtering while typing + explicit Enter/Search button only; zero keystroke auto-complete).
  - **D9 / Admin Role (B5):** `info@eatae.xyz` is granted `admin` via `public.user_roles` (`scripts/db/grant-admin.sql`), not an env var.
  - **Payment Livemode Hardening (B4):** Added strict `parsePaymentLivemode()` in `supabase/functions/_shared/payments/supabase-env.ts` and wired it across `create-checkout`, `get-billing-status`, `manage-subscription`, and `payment-reconcile` so only `"true"` and `"false"` are accepted (eliminating silent sandbox fallback on `"live"`, `"1"`, or unset).
- **2026-12-25 (Owner / WP7f — Pre-Switch Gate Remediation):**
  - Hardened `scripts/db/load-production-config.sh` and `scripts/deploy/deploy-db.sh --apply-production-seed` to refuse both staging project refs (`vpqgwqbkdxaqtqpewcvf` and `ozvezgyihzpfzalzpyho`).
  - Added transactional, idempotent `scripts/db/pause-checkout.sql` and `scripts/db/resume-checkout.sql` (verified on PG 17) so rollback pauses new checkouts first and post-M4 live checkouts stay closed during the non-sales testing phase.
  - Removed Nominatim keystroke auto-complete from `useNominatimSearch.ts` / `LocationInput.tsx` (M8 OSMF compliance: offline bilingual city filtering while typing + explicit Enter/Search button only).
  - Recorded the owner's decision to stay on Supabase Free plan + unpaid Gemini during the current non-sales testing phase, clarified Supabase Pro (automated daily backups) vs. PITR (separate paid add-on on top of Pro), and codified the mandatory 6-item **Before Opening Public Sales** gate above.
- **2026-12-26 (Owner / Cutover Clearance — Accepted Risk & M4 Sequence):**
  - Recorded Claude Code's D3 noted disagreement as an explicit **Accepted Risk — NOT resolved** (unpaid Google Gemini API on a publicly accessible site conflicts with Google's Gemini API Terms for EEA, Switzerland, and UK users; remains open until Google Gemini Paid Services is enabled before opening public sales).
  - Updated cutover runbooks (`worker/HOSTING-AND-DNS.md`, `docs/migration/04-owner-runbook.md`) to pause live checkouts (`scripts/db/pause-checkout.sql`) **before** requesting the M4 refund, immediately trigger and verify HTTP 200 for all 4 Vault-backed HTTP cron jobs upon enabling `pg_cron`, and clarify rollback criteria (a pending refund approval alone is NOT a reason to roll back).

---

## WP0 Baseline & Code Inventory (2026-12-23)

### 1. Base commit and branch check

- `main` / `origin/main`: `7e74c6ed` (`Merge pull request #231 from shiapenn/chore/repo-reorg-and-docs-overhaul`) — matches the audited commit `7e74c6ed` in `00-migration-brief.md`.
- `migration/integration` / `origin/migration/integration`: exists at `55ae929f` (`Add migration plan`), 1 commit ahead of `7e74c6ed`.
- Diff `7e74c6ed..55ae929f`: 15 files added under `.agents/**` and `docs/migration/**` only; 0 changes to application code, database migrations, Edge Functions, or dependencies.

### 2. Git history secret scan

- `gitleaks detect --source . --redact=100 --no-banner --log-opts="HEAD"`: 2,332 commits scanned (76.15 MB), 24 findings.
- `gitleaks detect --source . --redact=100 --no-banner --log-opts="--all"`: 2,458 commits scanned (78.05 MB), 28 findings.
- Provider secret prefix history check (`pdl_live_`, `pdl_sdbx_`, `sk_live_`, `whsec_`, `sbp_`, `sb_secret_`, `AIzaSy`): hits appear only in unit/Deno tests, prefix-validator scripts, and documentation guides.
- **Result: zero private server secrets found in Git history** (no `service_role` keys, payment API/webhook secrets, AI keys, Resend keys, Cloudflare tokens, cron secrets, or database passwords).
- Breakdown of the 28 gitleaks matches:
  - **Test fixtures & test suites (18):** sanitized Stripe fixtures in `docs/contracts/fixtures/stripe/*.json` and synthetic test keys in `src/__tests__/` and `supabase/functions/**/__tests__/`.
  - **Public Paddle client-side tokens (5):** `src/config/paddle.ts` (4 historical commits) and 1 archived doc (`docs/work-packages/payment-architecture/p3-wp05-paddle-go-live-plan.md`); intentionally public client-side tokens (`test_*` / `live_*`).
  - **Tracked `.env` file (3 commits):** `.env` is currently tracked in Git (`git ls-files .env`) despite `.env` being listed in `.gitignore`. It contains the old project's `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_URL`, and public legacy `anon` JWT (`VITE_SUPABASE_PUBLISHABLE_KEY`). **Follow-up (WP3 / pre-cutover):** untrack `.env` (`git rm --cached .env`) on the migration branch so local edits cannot accidentally stage real secrets.
  - **Hardcoded old project URL & anon JWT in Worker (2):** `worker/social-preview/wrangler.toml` and `worker/social-preview/src/dashboard-entry.ts` contain the old project's `SUPABASE_FUNCTIONS_URL` (`yityvtolpcpbmxqnddan`) and legacy `anon` JWT. **Follow-up (WP6).**

### 3. Pre-change baseline checks (commit `55ae929f`)

Environment: Bun `1.4.5`, Node `v26.14.0`, Deno `2.9.8`.

| Check           | Command                                                                                                                                                                                                 | Result                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Install         | `bun install --frozen-lockfile`                                                                                                                                                                         | PASS (579 packages, 1.87s)                                                                          |
| Format          | `bun run format:check`                                                                                                                                                                                  | PASS (exit 0)                                                                                       |
| Lint (CI)       | `bun run lint:ci`                                                                                                                                                                                       | PASS (exit 0, 0 warnings)                                                                           |
| Lint (all)      | `bun run lint`                                                                                                                                                                                          | PASS (exit 0)                                                                                       |
| Typecheck       | `bun run typecheck`                                                                                                                                                                                     | PASS (exit 0)                                                                                       |
| Build + sitemap | `bun run build`                                                                                                                                                                                         | PASS (exit 0; 3,539 modules, 2.47s)                                                                 |
| Guard scripts   | `bun run check:guards`                                                                                                                                                                                  | PASS (exit 0; all 10 guards passed)                                                                 |
| Unit tests      | `NODE_OPTIONS="--no-experimental-webstorage" bun run test`                                                                                                                                              | PASS (exit 0; 132 passed / 1 skipped of 133 files; 1,255 passed / 7 skipped of 1,262 tests; 40.92s) |
| Edge typecheck  | `deno check --no-config supabase/functions/*/index.ts supabase/functions/_shared/payments/purchase-management-runtime.ts $(find supabase/functions/_shared/payments/core -type f -name '*.ts' \| sort)` | PASS (exit 0)                                                                                       |
| Edge tests      | `deno test supabase/functions/`                                                                                                                                                                         | PASS (exit 0; 419 passed, 0 failed)                                                                 |

Notes:

- The 7 skipped unit tests are opt-in hosted-DB tests (`monetizationSafeguards.test.ts` [6], `phase3DatabaseSafeguards.test.ts` [1]) gated on `EATAE_VERIFY_LIVE_SETTINGS=1` / `EATAE_VERIFY_PHASE3_DB=1`.
- Not run in WP0: `bun run test:db` (requires disposable local Postgres 17 — owned by WP1) and `bun run test:browser` (Chromium browser suite — CI-isolated / WP6–WP7).

### 4. Code-derived inventory (R12 resolved)

#### 4a. AI gateway hostname and model settings (R12)

- **Authoritative hostname in code:** `https://ai.gateway.lovable.dev/v1/chat/completions` (`supabase/functions/generate-menu/index.ts:57`).
  - Reconciles R12: Audit 1 (`ai.gateway.lovable.dev`) matches the code; Audit 2 (`ai.lovable.dev`) is incorrect.
- **Secret used:** `LOVABLE_API_KEY` (`supabase/functions/generate-menu/index.ts:213`).
- **Default model & settings:** `DEFAULT_AI_MODEL = "google/gemini-2.5-flash"` (`supabase/functions/generate-menu/generation-config.ts:9`), overridable via `app_settings` keys `generation.model`, `generation.fallback_model`, `generation.temperature_x100`, and `generation.validator.*`. `MODEL_ID_PATTERN` currently requires `<provider>/<model-id>` (WP2 will update for direct Gemini API).

#### 4b. Secrets and environment variables (derived from code)

**Client (`import.meta.env` in `src/`):**

| Variable                        | Where read                                                         | Notes                                                                    |
| ------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `VITE_SUPABASE_URL`             | `src/integrations/supabase/client.ts`, `src/hooks/useAuth.ts`      | Public Supabase project URL                                              |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `src/integrations/supabase/client.ts`                              | Public publishable/anon key (WP3: verify new `sb_publishable_*` support) |
| `VITE_GOOGLE_PLACES_API_KEY`    | `src/components/LocationInput.tsx`, `src/hooks/useGooglePlaces.ts` | Public browser key; restrict HTTP referrer to final domains (R14)        |
| `VITE_SENTRY_DSN`               | `src/main.tsx`                                                     | Optional; active only when `import.meta.env.PROD`                        |

Note: `VITE_SUPABASE_PROJECT_ID` appears in `.env.example`/`.env` only (not read in `src/`). `src/config/paddle.ts` commits public Paddle client tokens and currently sets `PADDLE_CLIENT_ENV = "production"` (flag for WP3/WP5/R10 staging sandbox enforcement).

**Edge Functions (`Deno.env.get` / `getEnv` in `supabase/functions/` — 24 distinct variables):**

| Category                   | Variable                                                                                                                                                         | Functions / Shared Modules                                                                                                                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase platform (3)      | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`                                                                                                 | Directly in 18 functions plus shared helpers `_shared/menu-runtime.ts` (`admin-menu-content`, `authorize-menu-export`, `export-menu`, `generate-menu`, `menu-content`, `menu-og`, `shared-menu`) and `_shared/payments/purchase-management-runtime.ts` (`delete-menu-permanently`) |
| AI (1)                     | `LOVABLE_API_KEY`                                                                                                                                                | `generate-menu` (replace with Gemini API key in WP2)                                                                                                                                                                                                                               |
| Paddle (4)                 | `PADDLE_API_KEY_LIVE`, `PADDLE_API_KEY_SANDBOX`, `PADDLE_WEBHOOK_SECRET_LIVE`, `PADDLE_WEBHOOK_SECRET_SANDBOX`                                                   | `create-checkout`, `get-purchase-receipt`, `manage-subscription`, `payment-reconcile`, `payment-webhook/config.ts`, `sync-catalog`                                                                                                                                                 |
| Stripe (4, route disabled) | `STRIPE_SECRET_KEY_LIVE`, `STRIPE_SECRET_KEY_SANDBOX`, `STRIPE_WEBHOOK_SECRET_LIVE`, `STRIPE_WEBHOOK_SECRET_SANDBOX`                                             | `create-checkout`, `get-billing-status`, `get-purchase-receipt`, `manage-subscription`, `payment-reconcile`, `payment-webhook/config.ts`                                                                                                                                           |
| Payment control & ops (6)  | `PAYMENT_LIVEMODE`, `ENABLED_PAYMENT_ROUTES`, `PAYMENT_SANDBOX_USER_IDS`, `PAYMENT_RECONCILE_SECRET`, `PAYMENT_HEALTH_SECRET`, `SCHEDULED_CHANGE_WINDOW_MINUTES` | `create-checkout`, `get-billing-status`, `manage-subscription`, `payment-health-check`, `payment-reconcile`, `payment-webhook/config.ts`                                                                                                                                           |
| Cron (1)                   | `CRON_SECRET`                                                                                                                                                    | `cleanup-draft-menus`, `reset-weekly-counters`                                                                                                                                                                                                                                     |
| Email (1)                  | `RESEND_API_KEY`                                                                                                                                                 | `submit-feedback`                                                                                                                                                                                                                                                                  |
| PDF rendering (4)          | `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `BROWSERLESS_API_KEY`, `BROWSERLESS_BASE_URL`                                                                                   | `export-menu` (`BROWSERLESS_BASE_URL` is optional non-secret endpoint)                                                                                                                                                                                                             |

Discrepancies vs audit reports / README (R12):

- Audit 2 omitted all 10 payment secrets read via `payment-webhook/config.ts` (`loadConfigFromEnv`) and omitted `SUPABASE_*` reads inside `_shared/menu-runtime.ts` and `_shared/payments/purchase-management-runtime.ts` (which led Audit 2 to list 6 functions as using "None").
- `README.md` lists `GOOGLE_PLACES_API_KEY` and unsuffixed `STRIPE_SECRET_KEY` as backend secrets; neither is read anywhere in `supabase/functions/`.

**Cloudflare Worker (`worker/social-preview/`):** `SITE_URL`, `SUPABASE_FUNCTIONS_URL`, `SUPABASE_ANON_KEY`.

**GitHub Actions (`.github/workflows/ops-check.yml`):** `secrets.PAYMENT_HEALTH_SECRET` (workflow also hardcodes `https://yityvtolpcpbmxqnddan.supabase.co/functions/v1/payment-health-check` — WP6).

**Local tooling & test scripts (`process.env`):**

- `LOVABLE_DB_MIGRATION_URL` (`drizzle.config.ts`)
- `DATABASE_URL` (`scripts/db-tests/run.sh`, `replay.sh`)
- `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` (`scripts/monetization/{checkDatabase,extract,phase3Safeguards,safeguards}.ts`)
- `PADDLE_API_KEY_SANDBOX` / `PADDLE_API_KEY_LIVE` (`scripts/monetization/checkPaddle*.ts`, `paddleSandbox*.ts`)
- `EATAE_VERIFY_LIVE_SETTINGS`, `EATAE_VERIFY_PHASE3_DB`, `EATAE_NONADMIN_SESSION_FILE`, `EATAE_PHASE2_*`, `EATAE_PHASE3_*`, `LOVABLE_BROWSER_SUPABASE_SESSION_JSON` (`scripts/monetization/`, `src/__tests__/`)
- `APP_URL` (`vitest.browser.global-setup.ts`), `API2PDF_API_KEY` (`scripts/pdf-benchmark/renderers.ts`, benchmark fallback only)

#### 4c. Migration tooling

- **Legacy `supabase/migrations/`:** 44 SQL files (frozen, pre-monetization, out of sync with live DB).
- **Active `drizzle/migrations/`:** 62 SQL files matching 62 entries in `drizzle/migrations/meta/_journal.json` (tags `0000`..`0063`, with numbering gaps at `0049`/`0051`; `0063_reversible_menu_sharing.sql` is in the journal but unapplied on live — R1). Tooling: `drizzle-kit@0.31.11`, `drizzle-orm@0.45.4`, `drizzle.config.ts` (`LOVABLE_DB_MIGRATION_URL`), `drizzle/schema.ts`, `drizzle/unapplied/p2_wp05_rollback.sql`.
- **Seeds (`supabase/seeds/`):** `01_payment_foundation.sql` (applied separately by `scripts/db-tests/run.sh`).
- **DB test harness (`scripts/db-tests/`):** `replay.sh` replays `supabase/migrations/*.sql` + `drizzle/migrations/*.sql` into a local disposable Postgres 17 `*_test` DB; `run.sh` runs `seed.ts`, 21 SQL safeguard suites, `01_payment_foundation.sql`, `payment-cutover.sql`, and concurrency checks.
- **CI guard:** `scripts/monetization/checkMigrationNames.ts` checks `drizzle/migrations/*.sql` against `drizzle/migrations/meta/_journal.json` (must be updated or aligned when WP1 switches to Supabase CLI migrations under D4).

#### 4d. Every Lovable and old-project (`yityvtolpcpbmxqnddan`) reference

| Area                                   | Files                                                                                                                                                                                                                                                | Action / Owner                                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| npm packages                           | `package.json` (`@lovable.dev/cloud-auth-js`, `@lovable.dev/vite-plugin-dev-server-bridge`, `@lovable.dev/vite-plugin-hmr-gate`, `lovable-tagger`) + `bun.lock`                                                                                      | Remove in WP3                                                                                                                              |
| Build & lint config                    | `vite.config.ts` (`componentTagger`), `eslint.config.js` & `.prettierignore` (`src/integrations/lovable/index.ts`), `.lovable/north-star/north-star.md`                                                                                              | Clean up in WP3 (note: `eslint.config.js`, `.prettierignore`, `.lovable/` are outside WP3's current card ownership — coordinate follow-up) |
| Frontend OAuth & preview broker        | `src/integrations/lovable/index.ts`, `src/hooks/useAuthForm.ts`, `src/integrations/supabase/previewAuthStorage.ts`, `src/integrations/supabase/client.ts`, `src/hooks/useAuth.ts:81`                                                                 | Replace with Supabase Google OAuth & direct storage in WP3                                                                                 |
| AI Gateway & CORS                      | `supabase/functions/generate-menu/index.ts` (`ai.gateway.lovable.dev`, `LOVABLE_API_KEY`), `supabase/functions/_shared/cors.ts` (`ibuildeatae.lovable.app`, `*.lovable.app`, `*.lovableproject.com`)                                                 | Replace gateway & remove Lovable CORS origins in WP2 (R11, R13)                                                                            |
| Edge comments                          | `supabase/functions/_shared/payments/scheduled-changes-query.ts:10`                                                                                                                                                                                  | Optional cleanup in WP5                                                                                                                    |
| Database / Drizzle                     | `drizzle.config.ts` (`LOVABLE_DB_MIGRATION_URL`), `drizzle/README.md`, `drizzle/migrations/0041_*` (comment), `supabase/seeds/01_payment_foundation.sql` (comment)                                                                                   | Retire/archive in WP1 (D4)                                                                                                                 |
| Tests                                  | `src/__tests__/authEmailStep.test.tsx`, `src/__tests__/launchPathMatrix.test.ts`, `src/__tests__/publicSite.test.ts`, `src/__tests__/noPublicLovableBranding.test.ts` (keep branding guard)                                                          | Update mocks/origin assertions in WP2/WP3                                                                                                  |
| Legal copy                             | `src/content/legal/versions/{privacy,terms}/{2026-10-31,2026-12-07}.{en,zh}.json` (lists "Supabase, through Lovable Cloud")                                                                                                                          | Owner/legal follow-up (new versioned legal doc; do not mutate historical versions)                                                         |
| Old project ref `yityvtolpcpbmxqnddan` | `supabase/config.toml:1` (WP4), `.env` (untrack in WP3), `.github/workflows/ops-check.yml:53` (WP6), `worker/social-preview/{wrangler.toml,src/dashboard-entry.ts}` (WP6), `scripts/verify-edge-deploy.sh:28` (follow-up)                            | Update to new project ref per package                                                                                                      |
| Ops/docs                               | `scripts/monetization/safeguards.ts` (`LOVABLE_BROWSER_SUPABASE_SESSION_JSON`), `.env.example` (WP3), `README.md`, `AGENTS.md`, `src/README.md`, `worker/social-preview/{README,DEPLOY-DASHBOARD}.md`, `docs/{architecture,decisions,runbooks}/*.md` | Post-cutover / per-package doc updates                                                                                                     |
