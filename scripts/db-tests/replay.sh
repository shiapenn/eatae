#!/usr/bin/env bash
# Replays every repository migration into the Postgres at $DATABASE_URL (a
# disposable local/CI instance). Hosted-only extensions are skipped.
set -euo pipefail
case "${DATABASE_URL:-}" in *supabase.co*|*pooler.supabase*) echo "Refusing hosted database"; exit 2;; esac
if [[ ! "${DATABASE_URL:-}" =~ ^postgres(ql)?://([^@]+@)?(localhost|127\.0\.0\.1)(:[0-9]+)?/[a-zA-Z0-9_]*_test(\?.*)?$ ]]; then
  echo "Refusing database: DATABASE_URL host must be localhost/127.0.0.1 and database name must end in _test"; exit 2
fi
cd "$(dirname "$0")/../.."
: "${DATABASE_URL:?DATABASE_URL must point at a disposable Postgres}"
bun run scripts/monetization/checkMigrationNames.ts
run() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X "$@"; }
# Start from an empty database every time (disposable instance only).
run -c "DROP SCHEMA IF EXISTS public, auth, storage, extensions, drizzle, t, stage7_backup, stage7b_backup CASCADE; CREATE SCHEMA public;" >/dev/null 2>&1
run -f scripts/db-tests/shim.sql >/dev/null 2>&1
for f in supabase/migrations/*.sql drizzle/migrations/*.sql; do
  sed -E -e '/CREATE EXTENSION IF NOT EXISTS "(supabase_vault|pg_graphql|pg_stat_statements)"/d' \
         -e '/^--> statement-breakpoint/d' "$f" > /tmp/eatae-migration.sql
  if ! run -f /tmp/eatae-migration.sql >/tmp/eatae-migration.out 2>&1; then
    echo "FAILED: $f"; tail -5 /tmp/eatae-migration.out; exit 1
  fi
done
echo "replayed $(ls supabase/migrations/*.sql drizzle/migrations/*.sql | wc -l) migrations"
test -f drizzle/migrations/0019_phase9_saved_menu_lifecycle.sql
run -c "SELECT CASE WHEN to_regprocedure('public.restore_saved_menu(uuid)') IS NOT NULL AND to_regprocedure('public.purge_deleted_menus()') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='menu_lifecycle_guard' AND tgrelid='public.saved_menus'::regclass) THEN 'logical 0023 replay verified: 0019_phase9_saved_menu_lifecycle' ELSE NULL END AS lifecycle_migration" | grep 'logical 0023 replay verified'
