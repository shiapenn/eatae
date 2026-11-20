# P2-WP07 — payment-reconcile function and schedule

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP04 · **Estimate:** 1 days
- **Status:** done
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (deploy, schedule)

## Goal

Add the reconcile job: daily sweep, per-user refresh under a token-fenced lease, and follow-up retries.

## Tasks

- [ ] Daily schedule; on-demand user refresh reuses the existing lease pattern; retries failed follow-ups; reports drift count.
- [ ] Provider unreachable: event stays processed and the follow-up is retried (scenario 18).

## Exit gate

- [ ] Deno tests for lease contention, retry and drift reporting
- [ ] Schedule registered

## Manual Lovable actions

- Lovable: deploy in release-train step 2; register the daily schedule.
- **Phase 2 release train.** P2-WP04, P2-WP05 and P2-WP06 may merge as separate pull requests but are applied in ONE maintenance window, in this order: (1) Lovable applies the cutover migration (P2-WP05); (2) Lovable deploys the functions (P2-WP03, P2-WP04, P2-WP07); (3) Lovable publishes the frontend (P2-WP06). Old function names stay deployed until P2-WP06 is published, so the live app never calls a deleted function. `rollback.sql` (P2-WP05) reverses step 1 with one apply.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp07.md

## Evidence

- `payment-operational-functions` (44 checks) passes in `scripts/db-tests/run.sh`; Deno test suite `202 passed` (main CI `44472650797` @ `02fd2689`).
