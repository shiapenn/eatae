# P2-WP09 — Event replay test

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP08 · **Estimate:** 0.5 days
- **Status:** done
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Prove that re-applying every stored event on an empty schema reproduces the same state.

## Tasks

- [ ] Script exports events (scrubbed), replays them on a disposable Postgres and compares payments, subscriptions and entitlements.
- [ ] Run in CI nightly and before releases.

## Exit gate

- [ ] Replay produces identical state
- [ ] Nightly job configured

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp09.md

## Evidence

- Disposable Postgres replay harness (`scripts/db-tests/run.sh`): `93` migrations replayed, `49` active SQL files (through `0048_apply_payment_cancel_at_marker.sql`), `apply_payment_event` md5 `094fb07fd4e36f3890d7c0fb1302c31d`, `launch-path` (`49` checks), `lifecycle` (`43`), `replay-events` (`4` checks), `payment-operational-functions` (`44` checks), `payment-cutover` (`10` checks), `payment-apply-ref` (`11` checks including AZ1 cancel-clear), `p2_wp05_rollback.sql` verified.
