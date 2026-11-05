# P1-WP05 — Batch apply Phase 1, safeguards and types

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP02, P1-WP03A, P1-WP03B, P1-WP04 · **Estimate:** 1 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (CI disposable-Postgres proof), Lovable (apply, `run_sql` seeds, types)

## Goal

Apply the Phase 1 migration files with a proven disposable-Postgres CI result, a forward-fix plan and an exact object inventory.

> **Pipeline-probe amendment (5 Nov 2026):** Amending the earlier "apply everything together in P1-WP05" rule: **File 1 of P1-WP01** (creating **only** `payment_providers` with RLS, `enabled`, `retired`, `mode`) is applied **alone first** by Lovable as a pipeline probe. The remaining Phase 1 migration files (`P1-WP01` File 2 through `P1-WP03B`) are applied together in P1-WP05 after the probe succeeds, followed by the `supabase/seeds/` file via the `run_sql` tool.

## Tasks

- [ ] Disposable-Postgres proof: replay ALL repository migrations plus the Phase 1 files and `supabase/seeds/` in CI (`database-safeguards` job, since no local Postgres is installed on the development machine); run every SQL suite; record CI run ID, counts and result here.
- [ ] Write the object inventory: every table, index, constraint, trigger, function, policy and grant created, per file.
- [ ] Write the forward-fix plan: the platform cannot run destructive downgrades, so for a partial apply list the follow-up forward migration and the manual cleanup statements per file that Lovable would run with owner approval.
- [ ] Probe step (during P1-WP01): Lovable applies P1-WP01 File 1 (`payment_providers` only) alone first to verify the migration pipeline and `types.ts` regeneration.
- [ ] Batch step (in P1-WP05): Lovable applies the remaining Phase 1 migration files in order, then executes `supabase/seeds/01_payment_foundation.sql` via the `run_sql` tool.
- [ ] Pull the regenerated `types.ts`; commit (or verify after Lovable build action per the two-writer rule).
- [ ] Run the existing app test suite to confirm nothing changed for users.

## Exit gate

- [ ] Disposable-Postgres CI replay (`database-safeguards`) and all SQL suites green (result recorded)
- [ ] Object inventory and forward-fix plan committed in the execution report
- [ ] Hosted apply succeeded for the P1-WP01 File 1 probe and for the remaining Phase 1 files; `supabase/seeds/` applied via `run_sql`
- [ ] Generated types committed; existing tests pass

## Manual Lovable actions

- Lovable (probe, in P1-WP01): apply P1-WP01 File 1 (`payment_providers` only) as a pipeline probe.
- Lovable (batch, in P1-WP05): apply the remaining Phase 1 migration files in order; run `supabase/seeds/01_payment_foundation.sql` via the `run_sql` tool; regenerate types.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp05.md
