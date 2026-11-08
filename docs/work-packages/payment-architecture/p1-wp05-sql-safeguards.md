# P1-WP05 — Batch apply Phase 1, safeguards and types

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP02, P1-WP03A, P1-WP03B, P1-WP04 · **Estimate:** 1 days
- **Status:** done
- **Gate type:** both
- **Actor:** Antigravity (CI disposable-Postgres proof), Lovable (apply, `run_sql` seeds, types)

## Goal

Apply the Phase 1 migration files with a proven disposable-Postgres CI result, a forward-fix plan and an exact object inventory.

> **Whole pending queue execution (DL14, 5 Nov 2026):** Lovable confirmed that its platform migration tool always creates one new numbered migration, then runs Drizzle Kit, which executes every pending journal entry on `main` in order (each in its own transaction). The platform tool does not support applying a single migration file alone; the "apply 0035 alone as a pipeline probe" plan is withdrawn. All Phase 1 migration files (`0035` through `0039`) will be applied together in one run triggered by a trailing harmless migration (`COMMENT ON TABLE public.payment_providers IS '...'`), followed by `supabase/seeds/01_payment_foundation.sql` via the `run_sql` tool.

## Tasks

- [ ] Disposable-Postgres proof: replay ALL repository migrations plus the Phase 1 files and `supabase/seeds/` in CI (`database-safeguards` job, since no local Postgres is installed on the development machine); run every SQL suite; record CI run ID, counts and result here.
- [ ] Write the object inventory: every table, index, constraint, trigger, function, policy and grant created, per file.
- [ ] Write the forward-fix plan: the platform cannot run destructive downgrades, so for a partial apply list the follow-up forward migration and the manual cleanup statements per file that Lovable would run with owner approval.
- [ ] Trailing migration step: Lovable executes its migration tool with a harmless trailing SQL statement (`COMMENT ON TABLE public.payment_providers IS '...'`), prompting Drizzle Kit to apply `0035` through `0039` plus the trailing migration in sequence.
- [ ] Seed step: Lovable executes `supabase/seeds/01_payment_foundation.sql` via the `run_sql` tool in build mode.
- [ ] Pull the regenerated `types.ts`; commit (or verify after Lovable build action per the two-writer rule).
- [ ] Run the existing app test suite to confirm nothing changed for users.

## Exit gate

- [ ] Disposable-Postgres CI replay (`database-safeguards`) and all SQL suites green (result recorded)
- [ ] Object inventory and forward-fix plan committed in the execution report
- [ ] Hosted apply succeeded for all Phase 1 files (`0035`–`0039` + trailing migration); `supabase/seeds/` applied via `run_sql`
- [ ] Generated types committed; existing tests pass

> [!NOTE]
> **Phase 1 Gate Status:** Applied and verified, gate review pending owner smoke test (not marked signed).
> **Recorded Gate Deviations:**
>
> 1. The concurrent-apply test is deferred and must pass before the Phase 2 cutover migration is applied (changed from earlier wording "before the first live webhook").
> 2. No Stripe catalog rows seeded in Phase 1 (real Stripe test IDs will be populated via `sync-catalog` during Phase 2).
> 3. Partial-refund semantics locked to "any refund sets status to refunded and revokes entitlement" (granular balance tracking deferred to Phase 2).

## Manual Lovable actions

- Lovable (build mode): apply the whole pending queue via trailing migration SQL (`COMMENT ON TABLE public.payment_providers IS '...'`); run `supabase/seeds/01_payment_foundation.sql` via `run_sql`; report applied list and verify RLS.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp05.md
