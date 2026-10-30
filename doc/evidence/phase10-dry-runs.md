# Phase 10 — Stage 6/7 read-only prework

Inspection: 2026-10-30 05:40–05:42 UTC. No data changed, cleanup invoked, schedules written, secrets accessed or accounts deleted.

## Stage 6 scope inventory (not execution)

- 34 saved menus; **0** deleted menus satisfy the exact current `purge_deleted_menus` predicate (deleted, `purge_at <= now()`, no pending purchase created in the last 48 hours).
- 7 purchases; **0** pending purchases older than 48 hours at inspection.
- **0** menu events older than the settings-driven retention interval.
- `cron.job` returned **0 rows**; nothing scheduled.
- 31 objects in `menu-exports`; all 31 match owner/menu UUID-prefix shape. Storage table inspection is not an API-listing completeness/absence proof.
- The genuine `purge-menu-exports` dry-run endpoint requires service credential **and** CRON_SECRET. Those privileges are unavailable; **skipped**, not invoked and not represented as a successful dry run. Do not widen grants. No orphan-object candidate count is asserted from path shape alone.

Queries: read-only aggregate SELECTs on `saved_menus` with the purge function's predicate, `menu_purchases` status/48-hour cutoff, `menu_events` with `app_settings` raw JSON numeric retention, `cron.job`, and `storage.objects` prefix checks. No cleanup RPC was called.

## Stage 7 keep-account inventory

| Keep account            | Admin | Menus | Purchases |
| ----------------------- | ----- | ----: | --------: |
| info@eatae.xyz          | yes   |     7 |         0 |
| info.shiapenn@gmail.com | no    |    21 |         7 |
| kr.shiapenn@gmail.com   | no    |     4 |         0 |

`auth.users`: 4 total, 3 keep, 1 outside keep set. Profile joins identify **2 menus, 0 purchases** outside the keep set. This is an inventory, **not** authorization to wipe that account, its menus, usage, feedback, events, exports or anything else. No wipe endpoint with a verified dry-run transaction was exercised. Before any future execution enumerate every dependent table and exact mapped Storage paths, recheck counts, obtain `GO STAGE 7 KEEP=info@eatae.xyz` and separate `CONFIRM WIPE`; the keep set must include both named personal accounts above.

## Stage 9

`doc/patches/stage9-build-stamp.patch` replaces visible output with Helmet metadata, keeping the identifier. It is **unapplied**, not merged or published. Stateful Git branch operations are unavailable/forbidden in this environment; a patch is the safe handoff equivalent, not a claim that a branch exists. Stage 9 still requires its exact owner gate; current UI retains `Eatae · 20261030-phase10-v1`.
