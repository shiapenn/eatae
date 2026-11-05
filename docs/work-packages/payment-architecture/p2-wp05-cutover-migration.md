# P2-WP05 — Cutover migration and rollback

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP04 · **Estimate:** 1.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (apply)

## Goal

Switch the database readers to the neutral tables in one migration, with a one-apply rollback.

## Tasks

- [ ] Replace `get_effective_limits`, `consume_usage_quota_for`, `refund_eligibility_for` and the expiry function to read neutral tables.
- [ ] Disable the legacy expiry cron job with `cron.unschedule('<job name>')` if P0-WP06 confirms the migration runner allows it; otherwise the recorded workaround: Lovable runs `select cron.unschedule(...)` as a separate data operation in the same window.
- [ ] Schedule retry and purge jobs (same rule).
- [ ] Ship `rollback.sql` in the pull request with the exact previous bodies of every replaced function (copied from the deployed definitions) and the re-schedule statement.
- [ ] Post-window smoke checklist in Stripe test mode: one Menu Pass purchase, one subscription purchase, one refund — each verified in `payments` and `entitlements`.

## Exit gate

- [ ] Migration replays on disposable Postgres; all SQL suites green
- [ ] rollback.sql replays cleanly after the migration and restores previous behavior (tested)
- [ ] Legacy cron disabled; legacy-table CI guard green
- [ ] Smoke checklist passed after the window

## Manual Lovable actions

- Lovable: apply the cutover migration in release-train step 1 (and the cron data operation if needed).
- **Phase 2 release train.** P2-WP04, P2-WP05 and P2-WP06 may merge as separate pull requests but are applied in ONE maintenance window, in this order: (1) Lovable applies the cutover migration (P2-WP05); (2) Lovable deploys the functions (P2-WP03, P2-WP04, P2-WP07); (3) Lovable publishes the frontend (P2-WP06). Old function names stay deployed until P2-WP06 is published, so the live app never calls a deleted function. `rollback.sql` (P2-WP05) reverses step 1 with one apply.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp05.md
