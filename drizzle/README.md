# Database Migrations (`drizzle/`)

Active SQL schema migrations and the Drizzle journal for Eatae's Postgres database.

## Structure

| Path                            | Purpose                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------- |
| `migrations/`                   | Active numbered SQL migrations (`0000_*.sql` onward), replayed after `supabase/migrations/` |
| `migrations/meta/_journal.json` | Authoritative migration journal (plus snapshot files) checked by CI                         |
| `unapplied/`                    | Reverse/rollback SQL files (not replayed by `scripts/db-tests/replay.sh`)                   |
| `schema.ts`                     | Auto-generated placeholder — do not edit                                                    |

## Local Conventions

- **Journal parity:** Every `.sql` file in `migrations/` must have a unique numeric prefix (`0000_`, `0001_`, …) and a matching `entries[].tag` in `migrations/meta/_journal.json`. Enforced by `scripts/monetization/checkMigrationNames.ts` (part of `bun run check:guards`).
- **DDL only:** Migrations must contain schema DDL, functions, triggers, RLS policies, and grants only — no data statements, no `update_setting` calls, and no `pg_cron` scheduling. Put idempotent seeds in `supabase/seeds/` and cron jobs in [`docs/runbooks/pg-cron-schedules.md`](../docs/runbooks/pg-cron-schedules.md).
- **Reverse SQL:** Write matching rollback SQL in `unapplied/` before applying production migrations.
- **Testing & release:** Replay and verify changes locally with `bun run test:db` (disposable Postgres 17). Production migrations are executed by the owner in Lovable's SQL editor per [`docs/runbooks/release.md`](../docs/runbooks/release.md).

## Related Docs

- [`docs/architecture/migration-conventions.md`](../docs/architecture/migration-conventions.md)
- [`docs/runbooks/release.md`](../docs/runbooks/release.md)
- [`scripts/db-tests/AGENTS.md`](../scripts/db-tests/AGENTS.md)
