# Migration brief: move Eatae off Lovable

Version 2, 22 December 2026. Based on two Lovable audit reports (see `reference/`). The author has not seen the code: verify every claim before relying on it.

## Goal

Run Eatae (`eatae.xyz`) on infrastructure the owner controls, developed and deployed from Git and the CLI, with no build or runtime dependency on Lovable. Keep current behaviour, except for the defects listed below.

## Done means

- A clean clone builds and tests with documented commands.
- An empty Supabase project can be rebuilt from the repository plus the configuration load.
- No Lovable package, URL, key or broker remains in the build or runtime.
- Sign-in, menu generation, PDF export, sharing and unsharing, feedback email and sandbox payments pass end to end.
- Exactly one backend processes live payment events.
- Rollback steps are written and the old project is still intact.

## Repository facts

- Local repository: `/Users/shiapeng/Antigravity/eatae/`
- Audited Git commit: `7e74c6ed`. If the local HEAD differs, report the difference first.
- Old backend: Lovable Cloud, ref `yityvtolpcpbmxqnddan`, `eu-west-1`
- App: React 18, Vite 8, Tailwind 3; 24 Edge Functions; 32 tables; 86 functions; 6 cron jobs

## Hard rules

1. The old project is read-only. No agent connects to it or deploys to it.
2. No agent reads raw database exports or secret values. Agents use only the files in `derived/`.
3. Work happens on `migration/*` branches. `main` changes only at cutover. This protects the live site if Lovable's GitHub sync is on.
4. Only the owner merges pull requests.
5. Payments stay in sandbox until cutover.
6. No test users or test transactions are migrated.

## Stop and ask the owner before

1. Buying or upgrading a paid service
2. Changing DNS
3. Any live-mode payment action, including the webhook
4. Deleting anything in the old project
5. Removing or disconnecting Lovable Cloud
6. Merging into `main`

## Risks and defects

Each must end as Fixed, Not an issue (with evidence) or Accepted by owner.

| ID | Item | Package |
| --- | --- | --- |
| R1 | Migration `0063` is unapplied, so unsharing a menu fails | WP1 |
| R2 | Cron commands hardcode the old URL and keys | WP4 |
| R3 | `cleanup-draft-menus` and `reset-weekly-counters` have no cron job despite listing pg_cron as caller | WP4 |
| R4 | `option_policy_current` is not `security_invoker`; check who can read it | WP1 |
| R5 | `feedback` and `payment_contexts` grant writes to `public` | WP1 |
| R6 | Functions without gateway JWT checks, including paid PDF renderers | WP4 |
| R7 | `delete-menu-permanently` relies on the gateway check alone. A valid JWT is not proof of ownership | WP4 |
| R8 | New API keys are not JWTs. Server calls such as cron must send them on `apikey`, with the handler authorising | WP4 |
| R9 | New projects may not expose new tables to the Data API without explicit grants | WP1 |
| R10 | Copied configuration says Paddle is `live` with live price IDs. Staging must be forced to sandbox | WP1, WP5 |
| R11 | `gemini-2.5-flash` requests are reported to route to `gemini-3.5-flash-lite` since 1 December 2026. Choose and test models explicitly | WP2 |
| R12 | Reports disagree on the AI gateway hostname and give incomplete secret lists. Derive both from code | WP0 |
| R13 | CORS allows every `*.lovable.app` origin | WP2 |
| R14 | Google Places key must be restricted to final domains; keep existing Resend DNS records | WP6 |

## Sources for time-sensitive claims

- Supabase API keys: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys
- Supabase table exposure: https://supabase.com/changelog/45329
- Gemini model lifecycle: https://ai.google.dev/gemini-api/docs/deprecations
