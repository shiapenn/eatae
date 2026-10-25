#!/usr/bin/env bash
# Replays every repository migration into the Postgres at $DATABASE_URL (a
# disposable local/CI instance). Hosted-only extensions are skipped.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${DATABASE_URL:?DATABASE_URL must point at a disposable Postgres}"
run() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X "$@"; }
run -f scripts/db-tests/shim.sql >/dev/null
for f in supabase/migrations/*.sql drizzle/migrations/*.sql; do
  sed -E -e '/CREATE EXTENSION IF NOT EXISTS "(supabase_vault|pg_graphql|pg_stat_statements)"/d' \
         -e '/^--> statement-breakpoint/d' "$f" > /tmp/eatae-migration.sql
  if ! run -f /tmp/eatae-migration.sql >/tmp/eatae-migration.out 2>&1; then
    echo "FAILED: $f"; tail -5 /tmp/eatae-migration.out; exit 1
  fi
done
echo "replayed $(ls supabase/migrations/*.sql drizzle/migrations/*.sql | wc -l) migrations"
