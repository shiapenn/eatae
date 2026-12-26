# Eatae

Eatae is an AI-driven culinary planning web app. Given a date, location, guest count, budget, and dietary constraints, it composes a coherent multi-course menu with seasonal ingredients, cultural calendar awareness (Chinese lunar festivals and solar terms), and per-person pricing normalized to local purchasing power.

The free tier covers casual planning; paid tiers add larger weekly quotas, more saved menus, full recipe views, and watermark-free PDF/JPG exports.

## Tech Stack

- **Frontend & Edge Hosting:** React 18, TypeScript 5.9, Vite 8, Tailwind CSS 3, Radix UI / shadcn-ui, TanStack Query, React Router 7, `react-helmet-async`, `react-hook-form`, `lunar-typescript`, `html2canvas` + `jsPDF`, Sentry (`@sentry/react`), deployed on **Cloudflare Workers Static Assets** (`wrangler.jsonc`, `worker/hosting/`) at `https://eatae.xyz` (`www.eatae.xyz` redirects `301` via Cloudflare Zone Redirect Rule).
- **Backend:** Standalone **Supabase** projects in `us-east-2` (staging `ozvezgyihzpfzalzpyho`, production `ntaxnpipasthkvkffdru`) — Postgres with Row-Level Security, Storage, Supabase Vault + `pg_cron`, and 24 Deno Edge Functions (`supabase/functions/`).
- **AI & Services:** Direct **Google Gemini API** (`gemini-3.5-flash-lite` primary, `gemini-helium` with `thinkingLevel: "MINIMAL"` fallback via `GEMINI_API_KEY`), **Resend** Custom SMTP (Auth emails from `info@eatae.xyz`) & Resend API (feedback notifications), HTTP-referrer-restricted Google Places with OSMF-compliant explicit-search Nominatim fallback, Cloudflare Browser Rendering with Browserless fallback (`export-menu`).
- **Payments:** Provider-neutral architecture with **Paddle Billing** (strict `PAYMENT_LIVEMODE` `"true"` / `"false"` via `parsePaymentLivemode()`, live webhook `/functions/v1/payment-webhook/paddle`, sandbox webhook `/functions/v1/payment-webhook/paddle-sandbox`) and **Stripe** (disabled route retained for parity), routed through `public.payment_routes`, `public.payment_providers`, and `public.catalog_prices`.
- **Tooling:** Bun (`bun.lock` is authoritative), ESLint 9, Prettier 3, Husky + `lint-staged`, Supabase CLI migrations (`supabase/migrations/`), Vitest, Playwright, Wrangler 4.

## Repository Layout

| Path                                   | Description                                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [`src/`](src/README.md)                | React SPA source, components, pages, hooks, i18n, legal content, tokens, and Vitest suites          |
| [`supabase/`](supabase/README.md)      | Supabase CLI SQL migrations (`migrations/`), 24 Deno Edge Functions, `config.toml`, and seeds       |
| [`worker/`](worker/HOSTING-AND-DNS.md) | Cloudflare Workers Static Assets hosting (`worker/hosting/`) and standalone social preview worker   |
| [`scripts/`](scripts/README.md)        | Deployment (`scripts/deploy/`), operational DB (`scripts/db/`), CI guards, DB tests, and generators |
| [`drizzle/`](drizzle/README.md)        | Archived pre-migration Drizzle SQL history & journal (superseded by `supabase/migrations/`)         |
| [`docs/`](docs/README.md)              | Architecture, decisions, contracts, runbooks, and standards (see [`docs/INDEX.md`](docs/INDEX.md))  |
| `docs-data/`                           | Source registry (`registry.json` & schema) used to generate `docs/INDEX.md`                         |
| `public/`                              | Static assets, `_headers`, `_redirects`, and generated `sitemap.xml`                                |
| `tests/e2e/`                           | Staging end-to-end verification suite and self-tests                                                |
| `.github/workflows/`                   | CI (`ci.yml`), staging preview deploys (`preview-deploy.yml`), and ops monitoring (`ops-check.yml`) |
| [`AGENTS.md`](AGENTS.md)               | Repository-wide architecture and production-safety rules                                            |

## Quick Start

**Prerequisites:** Node 22+, Bun (`bun.lock` is authoritative), Deno (for Edge Function checks/tests), Supabase CLI (for DB/Edge deploys), and Postgres 17 (optional, for `bun run test:db`).

```bash
git clone <repo-url> eatae
cd eatae
cp .env.example .env       # Fill in client VITE_* values; never commit .env
bun install --frozen-lockfile
bun run dev                # Starts Vite dev server
```

### Common Commands

```bash
bun run dev                # Local dev server (runs predev sitemap generation)
bun run build              # Production build (runs prebuild sitemap generation)
bun run format:check       # Prettier check
bun run lint:ci            # ESLint on src/ with --max-warnings 0
bun run typecheck          # tsc for tsconfig.app.json and tsconfig.node.json
bun run check:guards       # 10 monetization & architecture guard scripts
bun run verify:quality     # format:check + lint:ci + typecheck + build + check:guards
bun run verify             # verify:quality + test
bun run test               # Vitest unit tests (one-shot)
bun run test:watch         # Vitest watch mode
bun run test:coverage      # Vitest with v8 coverage report
bun run test:browser       # Vitest browser regression suite (fails on skipped tests)
bun run test:db            # Disposable local Postgres 17 safeguards (requires DATABASE_URL)
bun run docs:index         # Regenerate docs/INDEX.md from docs-data/registry.json
bun worker/hosting/test/hosting.test.mjs
bun tests/e2e/self-test.mjs
deno test supabase/functions/
```

> **Node 25+/26 note:** Run unit tests with `NODE_OPTIONS="--no-experimental-webstorage" bun run test` so Node's experimental `localStorage` does not conflict with jsdom.

## Environment Variables

Client variables use the `VITE_` prefix and are bundled into the browser build (see [`.env.example`](.env.example)):

| Variable                        | Required    | Description                                                                           |
| ------------------------------- | ----------- | ------------------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | Yes         | Supabase project URL.                                                                 |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes         | Supabase publishable key (`sb_publishable_*`) or legacy anon key.                     |
| `VITE_GOOGLE_PLACES_API_KEY`    | Recommended | HTTP-referrer-restricted Google Places key (falls back to explicit-search Nominatim). |
| `VITE_PADDLE_ENV`               | Production  | `"production"` or `"sandbox"` (defaults/fails closed to `"sandbox"` if unset).        |
| `VITE_SENTRY_DSN`               | Optional    | Sentry DSN for browser error reporting (`src/main.tsx`, production builds only).      |

Server-only secrets belong in **Supabase Edge Function Secrets** (`supabase secrets set`, never with a `VITE_` prefix). Platform variables include `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Configured application secrets include `GEMINI_API_KEY`, `RESEND_API_KEY`, `CORS_ALLOWED_ORIGINS`, `PADDLE_API_KEY_LIVE`, `PADDLE_WEBHOOK_SECRET_LIVE`, `PADDLE_API_KEY_SANDBOX`, `PADDLE_WEBHOOK_SECRET_SANDBOX`, `STRIPE_SECRET_KEY_SANDBOX`, `STRIPE_WEBHOOK_SECRET_SANDBOX`, `PAYMENT_LIVEMODE` (strict `"true"` or `"false"`), `ENABLED_PAYMENT_ROUTES`, `PAYMENT_SANDBOX_USER_IDS`, `PAYMENT_RECONCILE_SECRET`, `PAYMENT_HEALTH_SECRET`, `CRON_SECRET`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `BROWSERLESS_API_KEY`, and optional `BROWSERLESS_BASE_URL` / `SCHEDULED_CHANGE_WINDOW_MINUTES`.

Cloudflare Worker runtime variables (`SUPABASE_FUNCTIONS_URL`, `SUPABASE_PUBLISHABLE_KEY`) are configured per environment in Cloudflare Workers / Wrangler `--var` (see [`worker/HOSTING-AND-DNS.md`](worker/HOSTING-AND-DNS.md)).

## Database Migrations, Cron Jobs & Deployment

- **Active migrations:** Supabase CLI SQL migrations under [`supabase/migrations/`](supabase/README.md), applied via `./scripts/deploy/deploy-db.sh`.
- **Operational DB scripts:** `scripts/db/{pause-checkout,resume-checkout,grant-admin}.sql` and `scripts/db/backup-pg-dump.sh`.
- **Scheduled jobs:** 8 Vault-backed `pg_cron` jobs defined in `supabase/migrations/20261223010000_cron_jobs.sql` and `20261224000000_cron_timeout_and_rls.sql`, configured with `scripts/deploy/vault-cron-setup.sql` (see [`docs/runbooks/pg-cron-schedules.md`](docs/runbooks/pg-cron-schedules.md)).
- **Release & rollback:** See [`docs/runbooks/release.md`](docs/runbooks/release.md) and [`docs/decisions/2026-12-26-post-lovable-migration.md`](docs/decisions/2026-12-26-post-lovable-migration.md).

## CI & Operations

CI (`.github/workflows/ci.yml`) runs on pushes and PRs to `main`:

- `quality` — `bun run verify:quality`, Worker bundling, `worker/hosting/test/hosting.test.mjs`, and `worker/social-preview` checks
- `unit-tests` — 3-way sharded `bun run test`
- `database-safeguards` — `bun run test:db` against disposable Postgres 17
- `browser` — `bun run test:browser` + `bun audit --audit-level=high`
- `deno-tests` — `deno check` + `deno test supabase/functions/`

Additional workflows: `.github/workflows/preview-deploy.yml` (staging Cloudflare Worker preview uploads) and `.github/workflows/ops-check.yml` (daily `payment-health-check` + weekly `PADDLE_API_KEY_LIVE` expiry check).

## Dependency Audits

When `bun audit --audit-level=high` flags stale transitive dependencies, regenerate `bun.lock` (`rm bun.lock && bun install`) and re-run audit, tests, and build.

## Key Links

- [`docs/INDEX.md`](docs/INDEX.md) — Generated documentation index
- [`docs/README.md`](docs/README.md) — Documentation layout and conventions
- [`AGENTS.md`](AGENTS.md) — Architecture, testing, and production-safety rules
- [`docs/runbooks/release.md`](docs/runbooks/release.md) — Production release workflow
- [`docs/decisions/2026-12-26-post-lovable-migration.md`](docs/decisions/2026-12-26-post-lovable-migration.md) — Post-Lovable infrastructure decisions & Before Opening Public Sales gate
- [`worker/HOSTING-AND-DNS.md`](worker/HOSTING-AND-DNS.md) — Cloudflare Workers hosting, DNS & rollback runbook
- Subdirectory guides: [`src/README.md`](src/README.md) · [`supabase/README.md`](supabase/README.md) · [`scripts/README.md`](scripts/README.md)

## Contributing

1. Create a feature branch (never force-push, rebase, or squash commits already on `main`).
2. Run `bun run verify:quality` and `bun run test` before committing (Husky runs `lint-staged` automatically).
3. Add tests in new test files and keep `deno test supabase/functions/` green.
4. Open a PR targeting `main`; CI must pass before owner review and merge.
