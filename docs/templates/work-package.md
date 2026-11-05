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

- Flow: Branch -> PR -> All CI green (incl. `ci-gate`) -> Auto-merge (squash) -> Verify `origin/main` green and verify expected files with `git ls-tree` -> Exact Lovable prompt -> Wait for owner confirmation.
- Merging is NOT deploying: never mark done until Lovable actions are applied and verified.
- Single writer for docs: Antigravity (via PR) owns `docs/`, `roadmap.md`, `docs/INDEX.md`, `docs-data/registry.json` and the WPs. Lovable must not author or commit docs and must never revert, restore or commit code (Lovable only pulls `main`, applies migrations, deploys named functions, adds secrets and publishes).
- Post-merge verification: after every merge, verify expected files on `origin/main` with `git ls-tree` and report it; CI green alone is not enough.
- Sync/revert stop rule: branch deletion is the owner's decision. If a `lovable-sync*` branch appears again, or a `"Reverted to commit..."` commit shows up on `main`, stop and tell the owner.
- Two-writer coordination (`main` has two writers): Lovable build mode commits directly to `main` without a PR or CI. When the owner says `"Lovable build action starting"`, merge nothing until the owner says `"done"`. After each Lovable action: run `git fetch`, list the new commits and files, compare them with what the action should touch, and check the CI status of the new `main` HEAD. If an unexpected file changed, or CI is red, stop and tell the owner.
- Scope guard: verify diff contains only files within WP scope before merge; stop and ask owner if out-of-scope files appear.
- Zero secrets or live keys in code/fixtures.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-<wp-id>.md
