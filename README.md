# Eatae

Eatae is an AI-driven culinary planning web app. Given a date, location, guest count, budget, and dietary constraints, it composes a coherent multi-course menu that fits the moment — including seasonal ingredients, cultural calendar awareness (Chinese lunar festivals and solar terms), and per-person pricing normalized to local purchasing power.

It is used by home cooks planning special meals and by hosts planning small dinners or events. The free tier covers casual planning; paid tiers add larger weekly quotas, more saved menus, full recipe view, and watermark-free PDF/JPG export of menus and dish cards.

## Architecture

Eatae is a single-page React application backed by Supabase. The browser talks to **Supabase Edge Functions** (Deno) for all server-side logic. The headline function, `generate-menu`, fans out to the **Lovable AI Gateway** running `google/gemini-2.5-flash` to produce, validate, and (when needed) repair a structured menu JSON. Persistent state — user profiles, saved menus, subscriptions, usage counters, feedback, and rate-limit windows — lives in **Supabase Postgres** under Row-Level Security.

Payments run through **Stripe** in test mode against a sandbox account, brokered by `create-checkout`, `customer-portal`, and `check-subscription` edge functions. Location autocomplete uses **Google Places** (with Nominatim as a fallback). Avatars are stored in **Supabase Storage**. Errors stream to **Sentry** when `VITE_SENTRY_DSN` is configured.

## Local Development

Prerequisites: Node 20+, Bun (the authoritative package manager — `bun.lock` is committed), and the Supabase CLI.

```bash
git clone <repo-url> eatae
cd eatae
npm install
supabase start             # boots local Postgres + Studio
cp .env.example .env       # then fill in the values listed below
npm run dev                # http://localhost:8080
```

`supabase start` prints local URLs and anon keys for the development stack. Copy them into your `.env` file.

## Environment Variables

### Client (`VITE_` prefix, exposed to the browser)

| Variable                        | Required | Description                                                 | Where to find it                                             |
| ------------------------------- | -------- | ----------------------------------------------------------- | ------------------------------------------------------------ |
| `VITE_SUPABASE_URL`             | Yes      | Supabase project URL.                                       | Lovable Cloud → Backend, or `supabase status` for local dev. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes      | Supabase anon/publishable key. Safe to ship to the browser. | Lovable Cloud → Backend, or `supabase status`.               |
| `VITE_SUPABASE_PROJECT_ID`      | Yes      | Supabase project ref, used by the generated client.         | Lovable Cloud → Backend.                                     |
| `VITE_GOOGLE_PLACES_API_KEY`    | Yes      | Google Places key for location autocomplete.                | Google Cloud Console → APIs → Credentials.                   |
| `VITE_SENTRY_DSN`               | Optional | Sentry DSN for browser error reporting.                     | Sentry → Project Settings → Client Keys.                     |

### Edge Function Secrets (server-only)

| Variable                    | Required | Description                                                 | Where to find it                                           |
| --------------------------- | -------- | ----------------------------------------------------------- | ---------------------------------------------------------- |
| `SUPABASE_URL`              | Yes      | Same as the client URL but available in functions.          | Auto-injected by Supabase.                                 |
| `SUPABASE_ANON_KEY`         | Yes      | Anon key for user-context calls.                            | Auto-injected.                                             |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes      | Service-role key for admin writes (rate limits, webhooks).  | Auto-injected.                                             |
| `LOVABLE_API_KEY`           | Yes      | Token for the Lovable AI Gateway (Gemini).                  | Lovable Cloud → Connectors → AI Gateway.                   |
| `STRIPE_SECRET_KEY`         | Yes      | Stripe secret key (test mode for development).              | Stripe Dashboard → Developers → API keys.                  |
| `CRON_SECRET`               | Yes      | Shared secret guarding scheduled cleanup functions.         | Generate any high-entropy string and set it on both sides. |
| `RESEND_API_KEY`            | Optional | Required only if transactional/feedback emails are enabled. | Resend Dashboard → API Keys.                               |

## Database Setup

Apply migrations:

```bash
supabase db push
```

After migrating, verify that the `auth.users` triggers are wired (they create `profiles`, `subscriptions`, and `usage_counters` rows on signup):

```sql
SELECT trigger_name, event_object_schema, event_object_table, action_timing, event_manipulation
FROM information_schema.triggers
WHERE trigger_schema IN ('public', 'auth') OR event_object_schema IN ('public', 'auth')
ORDER BY event_object_table, trigger_name;
```

You should see `on_auth_user_created` and `on_auth_user_created_tier` on `auth.users`.

To grant the admin role to a user after signup, insert a row into `user_roles`:

```sql
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin' FROM auth.users WHERE email = '<your-admin-email>';
```

## Edge Function Deployment

```bash
supabase functions deploy --all
```

Set or rotate function secrets either through Lovable Cloud (Backend → Secrets) or via the CLI:

```bash
supabase secrets set LOVABLE_API_KEY=...
supabase secrets set STRIPE_SECRET_KEY=...
```

Lovable-managed projects redeploy edge functions automatically when their source changes.

## Running Tests

```bash
npm run test            # Vitest unit tests (one-shot)
npm run test:watch      # watch mode
npm run test:coverage   # with v8 coverage report
```

End-to-end coverage of the Stripe checkout flow runs under Playwright in test mode (using card `4242 4242 4242 4242`). Add new specs to `e2e/` and run with `npx playwright test` once the harness is wired in CI.

## Deployment

Eatae uses Lovable's push-to-deploy model. Frontend changes go live after clicking **Update** in the Publish dialog; edge functions and database migrations deploy automatically on push. CI (`.github/workflows/ci.yml`) must be green before merging to `main` — it runs `bun run lint`, `bunx tsc --noEmit`, and `bun run test` on Bun.

Inspect runtime behavior from the Supabase project dashboard (Edge Functions → Logs) and Sentry (browser errors).

## Dependency Audits & Lockfile Maintenance

CI runs `bun audit --audit-level=high`. Two hard-won lessons — read these before debugging a red audit:

- **Regenerate, don't patch.** `bun update` only refreshes direct dependencies; stale transitive pins survive underneath and resurface in the next audit. When the audit goes red, delete `bun.lock` and run `bun install` to re-resolve the whole tree from scratch, then re-run the audit, tests, and build.
- **Auto-generated files revert silently.** `src/integrations/supabase/{client,types,previewAuthStorage}.ts` and `src/integrations/lovable/index.ts` carry a "do not edit" banner and are regenerated by the platform on sync — any hand-edit (including lint fixes) is silently overwritten later. They are excluded from ESLint for this reason; never hand-fix them, and add any future platform-generated file to the same ignore list.
- **Sandbox note:** `bun audit`'s registry endpoint returns 404 from some sandboxed environments (observed 2026-09). That's an environment limitation, not a Bun outage — CI's own `bun audit` call on GitHub runners is unaffected. Locally you can fall back to the npm advisory API.

## Contributing

1. Create a feature branch.
2. Run `npm run format` and `npm run lint` before committing — a Husky pre-commit hook also runs `lint-staged` automatically.
3. Add tests for new logic. Keep `npm run test` green.
4. Open a PR; CI must pass before review.
