# Antigravity parallel execution plan

## Architecture

```text
Owner (approves, merges, holds secrets)
  |
Orchestrator  (main agy session; also the internal critic)
  |-- Workers   up to 3 at once, each in its own Git worktree
  |-- Verifier  fresh subagent per pull request, no worker reasoning
  |
External critic (Claude), relayed by the owner before cutover
```

The orchestrator plans, dispatches, reviews and records. It does not write product code, so it can judge it.

## Waves

| Wave | Packages | Parallel | Starts when |
| --- | --- | --- | --- |
| 0 | WP0 Baseline | 1 | Owner setup is done |
| 1 | WP1 Database, WP2 AI, WP3 Frontend and auth | 3 | WP0 merged |
| 2 | WP4 Function security and cron, WP5 Payments, WP6 Hosting and CI | 3 | Wave 1 merged |
| 3 | WP7 Staging and end to end | 1 | Wave 2 merged, staging ready |
| 4 | WP8 Cutover | 1 | External review passed |

Workers in a wave own separate paths (see the task cards). A worker that needs a change elsewhere reports it instead of editing.

## Limits for a 16 GB M3

- At most 3 workers at once. Drop to 2 if macOS shows memory pressure.
- Only one local Supabase (Docker) instance, used by one agent at a time. WP1 owns it in wave 1.
- Run heavy jobs (full build, full test suite, type check) one at a time.
- Verifiers run one after another.
- If model usage limits are hit, finish open packages before starting new ones.

## Branches and pull requests

1. WP0 creates `migration/integration` from the audited commit.
2. Each worker is invoked with workspace `branch` (its own worktree) and creates `migration/wpN-short-name`.
3. The worker commits and **pushes before reporting**. Worktrees are removed when a subagent is killed.
4. The worker opens a pull request into `migration/integration`. The description states what changed, how to test it and which risk IDs it touches.
5. The verifier checks the pull request.
6. The orchestrator reviews the verifier report and the diff, then marks it ready or sends it back.
7. The owner merges. Batch merge requests once per wave.

Fresh worktrees have no `node_modules` or `.env` files. Each worker installs with the package manager that matches the lockfile.

## Dispatching a worker

Send only:

```text
Package: WPn
Read: docs/migration/00-migration-brief.md and the WPn card in 02-work-packages.md
Base branch: migration/integration
Derived inputs: <paths, if the card lists any>
```

## Dispatching a verifier

Send only the pull request number, the package ID and the base branch. Do not send the worker's report, chat or your own opinion.

## Failure handling

- Two failed verification rounds: stop that package and write the cause in `STATUS.md`. Retry with a new worker and a narrower task, or ask the owner.
- Merge conflict: the worker that owns the later pull request rebases.
- Blocked on owner input: collect questions and ask once per wave. Continue unblocked work.

## Status

Only the orchestrator edits `STATUS.md`. Workers return reports as messages; the orchestrator saves them in `reports/`. This avoids parallel edits to shared files.
