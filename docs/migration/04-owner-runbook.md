# Owner runbook

## A. Setup (once)

1. Unzip the pack at the repository root:
   ```bash
   cd /Users/shiapeng/Antigravity/eatae
   git status
   unzip -n ~/Downloads/eatae-migration-pack.zip
   ```
   `-n` never overwrites existing files. Adjust the zip path if needed.
2. Create the folders outside the repository:
   ```bash
   B=/Users/shiapeng/Downloads/_eatae/migration-off-lovable
   mkdir -p $B/exports $B/storage $B/secrets $B/derived
   chmod 700 $B/secrets $B/exports
   ```
3. Put a fresh Lovable database export in `exports/` and storage files in `storage/`. Keep a second copy somewhere safer than Downloads.
4. Install and sign in: `git`, `gh`, Docker, Supabase CLI, `bun`, `agy`, and PostgreSQL client tools (version at least that of the source; the export uses zstd compression).
5. Extract what agents may see, so they never open the raw export:
   ```bash
   cd $B
   pg_restore --schema-only -f derived/schema.sql exports/YOUR.backup
   pg_restore --data-only -n public -t app_settings -t option_catalog \
     -t option_policy_versions -t catalog_prices -t payment_providers \
     -t payment_routes -f derived/config-data.sql exports/YOUR.backup
   ```
   Open both files and check they contain no personal data or secrets. Schema dumps can include literal keys in function bodies.
6. Create the integration branch and commit the pack. Do not push to `main`.
   ```bash
   cd /Users/shiapeng/Antigravity/eatae
   git switch -c migration/integration
   git add docs/migration .agents
   git commit -m "Add migration plan"
   git push -u origin migration/integration
   ```
   This needs a GitHub remote. If there is none, create a private repository first.
7. Merge the rules in `antigravity-settings.sample.json` (in this folder) into `~/.gemini/antigravity-cli/settings.json`. Back up that file first. Do not use `--dangerously-skip-permissions`.
8. If your GitHub plan allows, protect `main`.

## B. Start

```bash
cd /Users/shiapeng/Antigravity/eatae
git switch migration/integration
agy --add-dir /Users/shiapeng/Downloads/_eatae/migration-off-lovable/derived
```

Then paste:

```text
You are the orchestrator and internal critic. Read docs/migration/README.md,
00-migration-brief.md and 01-parallel-execution-plan.md. Start with WP0.
Use the migration-worker and migration-verifier subagents. Do not write
product code yourself. Stop at every owner gate.
```

Run `/agents` to confirm both subagents are listed.

## C. Your jobs during the run

- Merge pull requests marked ready, once per wave.
- Before WP7: create the staging Supabase project and Cloudflare setup, create the Google OAuth client and API keys, and set secrets yourself from a file in `secrets/`. Never paste secrets into the chat.

## D. Cutover (approve each step)

1. External review passed.
2. Take a final export. Confirm it opens with `pg_restore --list`.
3. Production project ready: schema, configuration set to live, secrets set, jobs disabled.
4. Put the old site's checkout out of use.
5. Old project: stop `payment-reconcile-hourly` and `retry-failed-payment-events`.
6. Point the Paddle webhook at the new backend and enable the new jobs.
7. Switch DNS. Remove the `_lovable` TXT record only after the fallback period.
8. Smoke test: sign-in, generation, PDF, share and unshare, feedback email, checkout display.
9. Disconnect Lovable's GitHub sync, then merge `migration/integration` into `main`.
10. Keep the old project for at least 7 days. Remove Lovable Cloud only after a final download.

## E. Rollback

Before removal of the old project: restore the DNS records, point the Paddle webhook back, re-enable the old payment jobs and disable the new ones. Reconcile any payment made in between using the Paddle dashboard. Record the current DNS values before step 7.
