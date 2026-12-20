# Eatae

Eatae is an AI-driven culinary planning web app. Given a date, location, guest count, budget, and dietary constraints, it composes a coherent multi-course menu with seasonal ingredients, cultural calendar awareness (Chinese lunar festivals and solar terms), and per-person pricing normalized to local purchasing power.

The free tier covers casual planning; paid tiers add larger weekly quotas, more saved menus, full recipe views, and watermark-free PDF/JPG exports.

## Tech Stack

- **Frontend:** React 18, TypeScript 5.9, Vite 8, Tailwind CSS 3, Radix UI / shadcn-ui, TanStack Query, React Router 7, `react-helmet-async`, `react-hook-form`, `lunar-typescript`, `html2canvas` + `jsPDF`, Sentry (`@sentry/react`)
- **Backend:** Supabase (hosted on Lovable Cloud) — Postgres with Row-Level Security, Storage, and Deno Edge Functions (`supabase/functions/`)
- **AI & Services:** Lovable AI Gateway (`google/gemini-2.5-flash` via `generate-menu`), Google Places with Nominatim fallback, Cloudflare Browser Rendering with Browserless fallback (`export-menu`)
- **Payments:** Provider-neutral architecture with **Paddle (live)** and **Stripe (sandbox-only)** routed through `public.payment_routes`, `public.payment_providers`, and `public.catalog_prices`
- **Tooling:** Bun (`bun.lock` is authoritative), ESLint 9, Prettier 3, Husky + `lint-staged`, Drizzle ORM / Kit (SQL migrations & journal), Vitest, Playwright

## Repository Layout

| Path                                                        | Description                                                                                        |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [`src/`](src/README.md)                                     | React SPA source, components, pages, hooks, i18n, legal content, tokens, and Vitest suites         |
| [`supabase/`](supabase/README.md)                           | Deno Edge Functions, `config.toml`, frozen legacy migrations, and idempotent seeds                 |
| [`drizzle/`](drizzle/README.md)                             | Active numbered SQL migrations, Drizzle journal, and rollback SQL under `unapplied/`               |
| [`scripts/`](scripts/README.md)                             | CI guard scripts, disposable Postgres tests, PDF benchmark, font/legal/docs generators             |
| [`docs/`](docs/README.md)                                   | Architecture, decisions, contracts, runbooks, and standards (see [`docs/INDEX.md`](docs/INDEX.md)) |
| `docs-data/`                                                | Source registry (`registry.json` & schema) used to generate `docs/INDEX.md`                        |
| `public/`                                                   | Static assets served directly by Vite                                                              |
| [`worker/social-preview/`](worker/social-preview/README.md) | Social preview worker                                                                              |
| `.github/workflows/`                                        | CI (`ci.yml`) and scheduled ops monitoring (`ops-check.yml`)                                       |
| [`AGENTS.md`](AGENTS.md)                                    | Repository-wide architecture and production-safety rules                                           |

## Quick Start

**Prerequisites:** Node 22+, Bun (`bun.lock` is authoritative), Deno (for Edge Function checks/tests), and Postgres 17 (optional, for `bun run test:db`).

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
deno test supabase/functions/
```

> **Node 25+/26 note:** Run unit tests with `NODE_OPTIONS="--no-experimental-webstorage" bun run test` so Node's experimental `localStorage` does not conflict with jsdom.

## Environment Variables

Client variables use the `VITE_` prefix and are bundled into the browser build (see [`.env.example`](.env.example)):

| Variable                        | Required | Description                                              |
| ------------------------------- | -------- | -------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | Yes      | Supabase project URL.                                    |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes      | Supabase anon/publishable key.                           |
| `VITE_SUPABASE_PROJECT_ID`      | Yes      | Supabase project ref for the generated client.           |
| `VITE_GOOGLE_PLACES_API_KEY`    | Yes      | Google Places key for location autocomplete.             |
| `VITE_SENTRY_DSN`               | Optional | Sentry DSN for browser error reporting (`src/main.tsx`). |

Server-only secrets belong in **Lovable Cloud → Backend → Secrets** (never with a `VITE_` prefix). Supabase injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Configured backend secrets include `LOVABLE_API_KEY`, `PADDLE_API_KEY_LIVE`, `PADDLE_WEBHOOK_SECRET_LIVE`, `PADDLE_API_KEY_SANDBOX`, `PADDLE_WEBHOOK_SECRET_SANDBOX`, `STRIPE_SECRET_KEY_SANDBOX`, `STRIPE_WEBHOOK_SECRET_SANDBOX`, `STRIPE_SECRET_KEY` (legacy sandbox), `PAYMENT_LIVEMODE`, `ENABLED_PAYMENT_ROUTES`, `PAYMENT_SANDBOX_USER_IDS`, `PAYMENT_RECONCILE_SECRET`, `PAYMENT_HEALTH_SECRET`, `CRON_SECRET`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `BROWSERLESS_API_KEY`, and `GOOGLE_PLACES_API_KEY`.

Optional / intentionally absent in production: `STRIPE_SECRET_KEY_LIVE` and `STRIPE_WEBHOOK_SECRET_LIVE` (Stripe is sandbox-only while Paddle serves live traffic), `RESEND_API_KEY` (feedback email fallback), `BROWSERLESS_BASE_URL`, and `SCHEDULED_CHANGE_WINDOW_MINUTES`.

## Database Migrations & Cron Jobs

- **Active migrations:** [`drizzle/migrations/`](drizzle/README.md) (tracked in `drizzle/migrations/meta/_journal.json`).
- **Frozen legacy migrations:** `supabase/migrations/` is frozen; do not modify existing files.
- **Conventions & release flow:** See [`docs/architecture/migration-conventions.md`](docs/architecture/migration-conventions.md) and [`docs/runbooks/release.md`](docs/runbooks/release.md).
- **Scheduled jobs:** `pg_cron` jobs are documented in [`docs/runbooks/pg-cron-schedules.md`](docs/runbooks/pg-cron-schedules.md) and managed via Lovable `run_sql` (never inside migration files).

## CI & Operations

CI (`.github/workflows/ci.yml`) runs on pushes and PRs to `main`:

- `quality` — `bun run verify:quality` (Prettier, ESLint, `tsc`, `vite build`, and `bun run check:guards`)
- `unit-tests` — 3-way sharded `bun run test`
- `database-safeguards` — `bun run test:db` against disposable Postgres 17
- `browser` — `bun run test:browser` + `bun audit --audit-level=high`
- `deno-tests` — `deno test supabase/functions/` + `deno check`

Scheduled ops monitoring (`.github/workflows/ops-check.yml`) runs `payment-health-check` daily and checks `PADDLE_API_KEY_LIVE` expiry weekly.

## Dependency & Generated File Notes

- **Lockfile audits:** When `bun audit --audit-level=high` flags stale transitive dependencies, regenerate `bun.lock` (`rm bun.lock && bun install`) and re-run audit, tests, and build.
- **Platform-generated files:** `src/integrations/supabase/{client,types,previewAuthStorage}.ts`, `src/integrations/lovable/index.ts`, and `drizzle/schema.ts` are auto-generated and revert on sync. Do not hand-edit them.

## Key Links

- [`docs/INDEX.md`](docs/INDEX.md) — Generated documentation index
- [`docs/README.md`](docs/README.md) — Documentation layout and conventions
- [`AGENTS.md`](AGENTS.md) — Architecture, testing, and production-safety rules
- [`docs/runbooks/release.md`](docs/runbooks/release.md) — Production release workflow
- Subdirectory guides: [`src/README.md`](src/README.md) · [`supabase/README.md`](supabase/README.md) · [`drizzle/README.md`](drizzle/README.md) · [`scripts/README.md`](scripts/README.md)

## Contributing

1. Create a feature branch (never force-push, rebase, or squash commits already on `main`).
2. Run `bun run verify:quality` and `bun run test` before committing (Husky runs `lint-staged` automatically).
3. Add tests in new test files and keep `deno test supabase/functions/` green.
4. Open a PR; CI must pass before owner review and merge.
