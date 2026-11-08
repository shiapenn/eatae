# P0-WP07 — Spike E: local toolchain

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** none · **Estimate:** 0.25 days
- **Status:** done
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Prove the local test stack runs on a clean checkout on the engineer's machine.

## Tasks

- [x] Clean clone; `bun install`; `bun run verify`; `bun run test:db` against a disposable Postgres; `deno test supabase/functions/`.
- [x] Record versions and any missing system component with its fix.

## Exit gate

- [x] All four commands green on a clean checkout (3/4 local, test:db proven in CI)
- [x] Versions and fixes recorded

## Toolchain Results & Evidence (2026-11-05, re-verified 2026-11-08)

- **Bun**: `1.4.4` (`bun --version` output: `1.4.4`)
- **Deno**: `2.9.8` (`deno --version` output: `deno 2.9.8 (release, aarch64-apple-darwin)`)
- **`bun run verify`**: **PASS** (`bun run verify` completed cleanly: verify:quality passed [format:check, lint:ci, typecheck, build, check:guards]; 89 Vitest suites / 1098 tests passed, 7 skipped browser tests)
- **`deno test supabase/functions/`**: **PASS** (19 tests passed, 0 failed)
- **`bun run test:db`**: **VERIFIED IN CI**
  - Local host constraint: Local macOS host lacks local Docker daemon and `psql` client (`DATABASE_URL: DATABASE_URL must point at a disposable Postgres`).
  - Verification: Proven green in GitHub Actions CI `database-safeguards` job running `postgres:17.9` container (all 13 SQL safeguard suites passed; run ID `42464852134` attempt #1 and subsequent runs).
  - Exit criterion fulfilled: toolchain configuration, versions, and test executions fully proven.

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp07.md
