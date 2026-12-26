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

See `docs/migration/06-account-switch-runbook.md` for switching staging and production to the new Supabase account (`us-east-2`), and `worker/HOSTING-AND-DNS.md` (Sections 3–5) for pre-cutover verification, the Cloudflare Custom Domain single gated switch, and the exact inverse rollback.

1. External review passed and pre-cutover verification complete: production Supabase project (`us-east-2`) ready with live schema/config, secrets set (`PAYMENT_LIVEMODE="true"`, `ENABLED_PAYMENT_ROUTES="paddle:live"`), 8 `pg_cron` jobs disabled, Resend Custom SMTP verified to an outside address, admin role granted, and `eatae-web` verified on `workers.dev` without Custom Domains yet (`worker/HOSTING-AND-DNS.md` Section 3).
2. Put the old Lovable site's checkout out of use **first** (M5 — before taking any final database export, so no new purchases can occur during the export and cutover window).
3. Old project: stop payment background jobs (`payment-reconcile-hourly`, `retry-failed-payment-events`, `expire-stale-pending-payments`, etc.).
4. Take the final database export from the old project and confirm it opens with `pg_restore --list`. Run an initial production backup and enable the Free-plan `pg_dump` schedule (`scripts/db/backup-pg-dump.sh`, M6).
5. **Record the existing pre-cutover Paddle Live webhook destination URL** first (so rollback can restore it verbatim), then point the Paddle Live webhook at the new production backend (`/functions/v1/payment-webhook/paddle`), update `.github/workflows/ops-check.yml` repository variables/secret for production, and enable all 8 `pg_cron` jobs on the new project.
   - **Immediate HTTP cron verification (do not wait days for weekly jobs):** Immediately after enabling all 8 `pg_cron` jobs, trigger all 4 Vault-backed HTTP cron jobs once (`purge-menu-exports` with `dry_run: true`, `payment-reconcile`, `cleanup-draft-menus`, `reset-weekly-counters`) and confirm HTTP `200` in `net._http_response` right away (`worker/HOSTING-AND-DNS.md` Section 4, Step 5).
   > **Webhook Path Note:** Sandbox uses `/functions/v1/payment-webhook/paddle-sandbox`, whereas Live uses `/functions/v1/payment-webhook/paddle` (do **not** append a `-live` suffix — `parseWebhookPath` only strips `-sandbox` and treats any other suffix as part of the provider name, silently ignoring live webhooks).
6. Execute the Cloudflare Custom Domain single gated DNS switch (`worker/HOSTING-AND-DNS.md` Section 4, Step 6): snapshot all current DNS records, delete only the old `eatae.xyz` and `www.eatae.xyz` web records (preserving all Resend `MX`/`TXT`/`DKIM` records and retaining `_lovable.eatae.xyz` TXT for the >=7-day fallback period), attach Custom Domains `eatae.xyz` and `www.eatae.xyz` to `eatae-web`, and lock down the temporary `workers.dev` origin.
7. Post-cutover smoke test on `https://eatae.xyz`: sign-in, generation, PDF export, share and unshare, feedback email, and live payment verification (**M4 — cleared 5-step sequence**):
   1. Buy **1 real Menu Pass** on `https://eatae.xyz`.
   2. Confirm `payment_events.status = 'processed'` (`livemode = true`), entitlement unlocked, and clean vector PDF downloads.
   3. Run `psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql` on production **BEFORE requesting the refund** and confirm a new checkout attempt is refused.
   4. Request the refund in Paddle Live Dashboard (confirm the Live webhook destination subscribes to `adjustment.created` and `adjustment.updated`).
   5. Close M4 **only when** the refund is approved, recorded in DB, and entitlement is revoked _(pending refund approval is expected — keep M4 open and checkout closed; a pending refund alone is NOT a reason to roll back)_.
   - Keep new live checkouts closed during the non-sales testing phase until you complete the **Before Opening Public Sales** gate (`docs/migration/05-decisions.md`) and run `scripts/db/resume-checkout.sql`.
8. Disconnect Lovable's GitHub sync, then merge `migration/integration` into `main`.
9. Keep the old project intact (checkout paused, jobs disabled) for at least 7 days. Remove Lovable Cloud and `_lovable.eatae.xyz` TXT only after the fallback period and a final download.

## E. Rollback

> **Rollback Criteria:** Roll back if **sign-in, menu generation, or payment processing fails** and cannot be fixed quickly. A **pending refund approval alone is NOT a reason to roll back** (keep M4 open and new checkouts closed while waiting for Paddle to approve the refund).

Before removal of the old project, follow the exact inverse rollback in `worker/HOSTING-AND-DNS.md` Section 5:

1. **Pause new checkouts on the new production project FIRST:** run `psql "$PROD_DATABASE_URL" -v ON_ERROR_STOP=1 -X -f scripts/db/pause-checkout.sql` (so zero new checkouts can start while existing webhooks and refunds keep working).
2. Detach Cloudflare Custom Domains (`eatae.xyz`, `www.eatae.xyz`) from `eatae-web` and recreate the pre-cutover DNS records recorded in Step 6.
3. Restore the **exact recorded pre-cutover Paddle Live webhook URL** saved in Step 5, disable all 8 new `pg_cron` jobs, and revert or pause `.github/workflows/ops-check.yml` production variables/secret.
4. Re-enable the old payment jobs and checkout, and reconcile any payment made in between using the Paddle Live dashboard.
