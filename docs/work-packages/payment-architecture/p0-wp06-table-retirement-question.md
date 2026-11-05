# P0-WP06 — Spike D: schema reset question (non-blocking)

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** none · **Estimate:** 0.5 (time-boxed) days
- **Status:** todo
- **Gate type:** manual
- **Actor:** Antigravity (question), Lovable (answer)

## Goal

Ask the platform, read-only, whether deprecated tables may be dropped or the schema reset with explicit approval. Time-boxed to half a day. Nothing depends on the answer; DL4 is already additive clean-slate.

## Tasks

- [ ] Ask Lovable (read-only, changing nothing) to answer each of the following four questions as `yes` / `no` / `unverified` with evidence, and record the answers verbatim:
  1. Can deprecated tables be dropped, or the schema reset, with explicit owner approval on this platform?
  2. Can `cron.unschedule` be run inside a migration (needed by P2-WP05)?
  3. Can the `update_setting` RPC run inside a migration, or does it need an authenticated admin context (needed by P1-WP04)?
  4. Does the migration runner accept data-only statements such as `UPDATE app_settings`?
- [ ] If a safe reset exists, record it as an optional post-Phase-5 cleanup task; otherwise record 'not available'.

## Exit gate

- [ ] Answers recorded in the execution report and DL4 notes
- [ ] Stopped at half a day regardless of outcome

## Manual Lovable actions

- None (read-only questions).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp06.md
