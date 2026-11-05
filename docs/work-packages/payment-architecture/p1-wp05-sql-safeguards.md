# P1-WP05 — Batch apply Phase 1, safeguards and types

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP02, P1-WP03A, P1-WP03B, P1-WP04 · **Estimate:** 1 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (local proof), Lovable (apply, types)

## Goal

Apply the Phase 1 migration files in one platform run with a proven local result, a forward-fix plan and an exact object inventory.

## Tasks

- [ ] Local proof: replay ALL repository migrations plus the Phase 1 files on a disposable Postgres; run every SQL suite; record command, counts and result here.
- [ ] Write the object inventory: every table, index, constraint, trigger, function, policy and grant created, per file.
- [ ] Write the forward-fix plan: the platform cannot run destructive downgrades, so for a partial apply list the follow-up forward migration and the manual cleanup statements per file that Lovable would run with owner approval.
- [ ] Lovable applies the files in timestamp order in one run (separate files, so a failure points to one file), then runs the P1-WP04 seed as a data operation.
- [ ] Pull the regenerated `types.ts`; commit.
- [ ] Run the existing app test suite to confirm nothing changed for users.

## Exit gate

- [ ] Local replay and all SQL suites green (result recorded)
- [ ] Object inventory and forward-fix plan committed in the execution report
- [ ] Hosted apply succeeded for every file; seed applied
- [ ] Generated types committed; existing tests pass

## Manual Lovable actions

- Lovable: apply the Phase 1 migration files in one run, in order; run the seed data operation; regenerate types.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp05.md
