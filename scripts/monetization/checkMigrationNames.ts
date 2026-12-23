/** ## Modification Guide: validate active Supabase CLI SQL migration names (YYYYMMDDHHMMSS_<slug>.sql) with unique timestamps; keep migrationNameIssues exported for unit tests. */
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

const SUPABASE_MIGRATION_PATTERN = /^(\d{14})_[a-z0-9_]+\.sql$/;

export function migrationNameIssues(files: string[], tags: string[]): string[] {
  const actual = files.filter((file) => file.endsWith(".sql")).sort();
  const expected = tags.map((tag) => `${tag}.sql`).sort();
  const issues = actual
    .filter((file) => !expected.includes(file))
    .map((file) => `Unjournaled SQL: ${file}`);
  issues.push(
    ...expected
      .filter((file) => !actual.includes(file))
      .map((file) => `Missing applied SQL: ${file}`)
  );
  const prefixes = actual.map((file) => file.split("_")[0]);
  if (new Set(prefixes).size !== prefixes.length) issues.push("Duplicate active migration number");
  return issues;
}

export function supabaseMigrationNameIssues(files: string[]): string[] {
  const actual = files.filter((file) => file.endsWith(".sql")).sort();
  if (actual.length === 0) {
    return ["No active SQL migrations found in supabase/migrations"];
  }
  const issues: string[] = [];
  const timestamps = new Set<string>();
  for (const file of actual) {
    const match = file.match(SUPABASE_MIGRATION_PATTERN);
    if (!match) {
      issues.push(
        `Invalid Supabase migration filename (expected YYYYMMDDHHMMSS_<slug>.sql): ${file}`
      );
      continue;
    }
    const ts = match[1];
    if (timestamps.has(ts)) {
      issues.push(`Duplicate active migration timestamp: ${ts}`);
    }
    timestamps.add(ts);
  }
  return issues;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkMigrationNames.ts")
) {
  const directory = resolve("supabase/migrations");
  const files = readdirSync(directory);
  const sqlFiles = files.filter((file) => file.endsWith(".sql")).sort();
  const issues = supabaseMigrationNameIssues(files);
  if (issues.length) throw new Error(issues.join("\n"));
  console.log(
    `Migration naming PASS: ${sqlFiles.length} active Supabase CLI SQL file(s) match YYYYMMDDHHMMSS_<slug>.sql with unique timestamps`
  );
}
