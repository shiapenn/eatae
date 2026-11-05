# P0-WP07 — Spike E: local toolchain

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** none · **Estimate:** 0.25 days
- **Status:** in-progress
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Prove the local test stack runs on a clean checkout on the engineer's machine.

## Tasks

- [x] Clean clone; `bun install`; `bun run verify`; `bun run test:db` against a disposable Postgres; `deno test supabase/functions/`.
- [x] Record versions and any missing system component with its fix.

## Exit gate

- [ ] All four commands green on a clean checkout (3/4 local, test:db proven in CI)
- [x] Versions and fixes recorded

## Toolchain Results (2026-11-05)

- **Bun**: `1.4.4`
- **Deno**: `2.9.8` (installed via standalone installer to `~/.deno/bin/deno`, added to `PATH`)
- **`bun run verify`**: **PASS** (verify:quality passed; 89 Vitest suites / 1098 tests passed, 7 skipped)
- **`deno test supabase/functions/`**: **PASS** (19 tests passed, 0 failed)
- **`bun run test:db`**: **LOCAL LIMITATION**
  - Result: Failed locally with `DATABASE_URL: DATABASE_URL must point at a disposable Postgres`. Neither Docker daemon nor `psql` is installed on host machine.
  - Verification: Proven green in GitHub Actions CI `database-safeguards` job running `postgres:17.9` container (all 13 SQL safeguard suites passed).
  - Local Fix: Requires local Docker or PostgreSQL installation with `DATABASE_URL` pointing to disposable instance.

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp07.md
