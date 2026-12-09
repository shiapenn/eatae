# Eatae

Eatae is an AI-driven culinary planning web app. Given a date, location, guest count, budget, and dietary constraints, it composes a coherent multi-course menu that fits the moment — including seasonal ingredients, cultural calendar awareness (Chinese lunar festivals and solar terms), and per-person pricing normalized to local purchasing power.

It is used by home cooks planning special meals and by hosts planning small dinners or events. The free tier covers casual planning; paid tiers add larger weekly quotas, more saved menus, full recipe view, and watermark-free PDF/JPG export of menus and dish cards.

## Architecture

Eatae is a single-page React application backed by Supabase (hosted on Lovable Cloud). The browser talks to **Supabase Edge Functions** (Deno) for all server-side logic. The headline function, `generate-menu`, calls the **Lovable AI Gateway** (`google/gemini-2.5-flash`) to produce, validate, and (when needed) repair a structured menu JSON. Persistent state — user profiles, saved menus, protected recipes, subscriptions, payments, usage counters, feedback, and rate-limit windows — lives in **Supabase Postgres** under Row-Level Security.

Payments use a provider-neutral architecture with **Paddle (live)** and **Stripe (sandbox-only)**, routed through `public.payment_routes`, `public.payment_providers`, and `public.catalog_prices`. Active payment Edge Functions are:

- `create-checkout` — resolves the active checkout route and creates a provider checkout session/transaction
- `payment-webhook` — unified webhook receiver (`/payment-webhook/{stripe|paddle}/{live|sandbox}`) with HMAC verification, idempotent ingestion, and advisory-locked event application
- `manage-subscription` — subscription cancellation, resumption, plan changes, and portal links
- `get-billing-status`, `get-payment-status`, `get-purchase-receipt` — owner-scoped billing and receipt queries
- `payment-reconcile` — hourly reconciliation for stale pending payments, subscription drift, and scheduled changes
- `payment-health-check` — read-only operational health endpoint checked daily by `.github/workflows/ops-check.yml`
- `sync-catalog` — admin-only catalog price synchronization

_(Legacy Stripe-only functions `stripe-webhook`, `check-subscription`, `customer-portal`, `resume-subscription`, `verify-menu-purchase`, and `sync-stripe-price` are retired.)_

Location autocomplete uses **Google Places** (with OpenStreetMap Nominatim as a fallback). Server-side PDF export uses Cloudflare Browser Rendering (primary) with Browserless fallback (`export-menu`), plus a client-side `html2canvas` + `jsPDF` fallback. Avatars and menu exports are stored in **Supabase Storage**. Errors stream to **Sentry** when `VITE_SENTRY_DSN` is configured.

## Local Development

Prerequisites: Node 22+, Bun (`bun.lock` is authoritative), Deno (for Edge Function checks/tests), and Postgres 17 (optional, for `bun run test:db`).

```bash
git clone <repo-url> eatae
cd eatae
bun install --frozen-lockfile
bun run dev                # http://localhost:8080
```

## Environment Variables

### Client (`VITE_` prefix, exposed to the browser)

| Variable                        | Required | Description                                                 |
| ------------------------------- | -------- | ----------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | Yes      | Supabase project URL.                                       |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes      | Supabase anon/publishable key. Safe to ship to the browser. |
| `VITE_SUPABASE_PROJECT_ID`      | Yes      | Supabase project ref, used by the generated client.         |
| `VITE_GOOGLE_PLACES_API_KEY`    | Yes      | Google Places key for location autocomplete.                |
| `VITE_SENTRY_DSN`               | Optional | Sentry DSN for browser error reporting (`src/main.tsx`).    |

### Edge Function Secrets (server-only, names only)

Platform-injected by Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

Configured backend secrets (managed in Lovable Cloud → Backend → Secrets):

| Secret Name                                                  | Role                                                                    |
| ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `LOVABLE_API_KEY`                                            | Token for the Lovable AI Gateway (`generate-menu`).                     |
| `PADDLE_API_KEY_LIVE`, `PADDLE_WEBHOOK_SECRET_LIVE`          | Paddle live API key and webhook signing secret (active live provider).  |
| `PADDLE_API_KEY_SANDBOX`, `PADDLE_WEBHOOK_SECRET_SANDBOX`    | Paddle sandbox API key and webhook signing secret.                      |
| `STRIPE_SECRET_KEY_SANDBOX`, `STRIPE_WEBHOOK_SECRET_SANDBOX` | Stripe sandbox API key and webhook signing secret (sandbox-only).       |
| `STRIPE_SECRET_KEY`                                          | Legacy sandbox Stripe secret key retained in backend secrets.           |
| `PAYMENT_LIVEMODE`, `ENABLED_PAYMENT_ROUTES`                 | Payment mode (`true`/`false`) and enabled `provider:environment` routes |
| `PAYMENT_SANDBOX_USER_IDS`                                   | Allowlisted user IDs permitted to hit sandbox payment routes.           |
| `PAYMENT_RECONCILE_SECRET`                                   | Bearer secret authenticating `payment-reconcile`.                       |
| `PAYMENT_HEALTH_SECRET`                                      | Header secret (`x-health-secret`) authenticating `payment-health-check` |
| `CRON_SECRET`                                                | Bearer secret guarding `reset-weekly-counters` & `cleanup-draft-menus`. |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `BROWSERLESS_API_KEY`       | PDF rendering credentials for `export-menu`.                            |
| `GOOGLE_PLACES_API_KEY`, `VITE_GOOGLE_PLACES_API_KEY`        | Google Places API keys.                                                 |

Optional / intentionally absent in production (referenced in code):

- `STRIPE_SECRET_KEY_LIVE`, `STRIPE_WEBHOOK_SECRET_LIVE` — intentionally absent; Stripe is sandbox-only while Paddle serves live traffic. See [docs/guides/stripe-go-live.md](docs/guides/stripe-go-live.md).
- `RESEND_API_KEY` — optional email notification fallback in `submit-feedback`.
- `BROWSERLESS_BASE_URL` — optional endpoint override in `export-menu`.
- `SCHEDULED_CHANGE_WINDOW_MINUTES` — optional window override in `payment-reconcile`.

## Database Migrations & Cron Jobs

- **Active migrations:** `drizzle/migrations/` (applied via Lovable Drizzle tooling; `drizzle/migrations/meta/_journal.json` tracks applied order).
- **Frozen legacy migrations:** `supabase/migrations/` is frozen and must not be modified.
- **Scheduled jobs:** `pg_cron` jobs are documented in [docs/guides/pg-cron-schedules.md](docs/guides/pg-cron-schedules.md) and managed via Lovable `run_sql` (never inside migration files).

## Running Tests & Verification

```bash
bun run verify:quality     # format:check, lint:ci, typecheck, build, check:guards
bun run test               # Vitest unit tests (one-shot)
bun run test:watch         # Vitest watch mode
bun run test:coverage      # Vitest with v8 coverage report
bun run test:browser       # Vitest browser regression suite
bun run test:db            # Disposable local Postgres 17 safeguards (requires DATABASE_URL)
deno test supabase/functions/
```

## CI & Deployment

CI (`.github/workflows/ci.yml`) runs on pushes and PRs to `main`:

- `quality` (`bun run verify:quality`: Prettier, ESLint with `--max-warnings 0`, `tsc`, `vite build`, and 10 monetization/architecture guard scripts via `bun run check:guards`)
- `unit-tests` (3-way sharded `bun run test`)
- `database-safeguards` (`bun run test:db` against disposable Postgres 17)
- `browser` (`bun run test:browser` + `bun audit --audit-level=high`)
- `deno-tests` (`deno test supabase/functions/` + `deno check`)

Scheduled ops monitoring (`.github/workflows/ops-check.yml`) runs `payment-health-check` daily and checks `PADDLE_API_KEY_LIVE` expiry weekly.

## Dependency Audits & Lockfile Maintenance

CI runs `bun audit --audit-level=high`. Two hard-won lessons — read these before debugging a red audit:

- **Regenerate, don't patch.** `bun update` only refreshes direct dependencies; stale transitive pins survive underneath and resurface in the next audit. When the audit goes red, delete `bun.lock` and run `bun install` to re-resolve the whole tree from scratch, then re-run the audit, tests, and build.
- **Auto-generated files revert silently.** `src/integrations/supabase/{client,types,previewAuthStorage}.ts` and `src/integrations/lovable/index.ts` carry a "do not edit" banner and are regenerated by the platform on sync — any hand-edit (including lint fixes) is silently overwritten later. They are excluded from ESLint for this reason; never hand-fix them, and add any future platform-generated file to the same ignore list.
- **Sandbox note:** `bun audit`'s registry endpoint returns 404 from some sandboxed environments (observed 2026-09). That's an environment limitation, not a Bun outage — CI's own `bun audit` call on GitHub runners is unaffected. Locally you can fall back to the npm advisory API.

## Contributing

1. Create a feature branch.
2. Run `bun run verify:quality` and `bun run test` before committing — a Husky pre-commit hook also runs `lint-staged` automatically.
3. Add tests for new logic and keep Deno edge-function tests (`deno test supabase/functions/`) green.
4. Open a PR; CI must pass before review.
