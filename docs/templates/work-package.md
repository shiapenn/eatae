# <WP id> — <title>

- **Plan:** docs/plans/<plan>.md (section …)
- **Phase:** <N> · **Depends on:** <WP ids> · **Estimate:** <days>
- **Status:** todo | in-progress | done | blocked
- **Gate type:** automated | manual (owner) | both

## Goal

## Tasks

- [ ]

## Acceptance criteria

- [ ]

## Manual Lovable steps

<migrations, deploys, secrets, publish — or "none">

## Workflow & Auto-merge Guardrails

- Flow: Branch -> PR -> All CI green (incl. `ci-gate`) -> Auto-merge (squash) -> Verify `main` green -> Exact Lovable prompt -> Wait for owner confirmation.
- Merging is NOT deploying: never mark done until Lovable actions are applied and verified.
- Scope guard: verify diff contains only files within WP scope before merge; stop and ask owner if out-of-scope files appear.
- Zero secrets or live keys in code/fixtures.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-<wp-id>.md
