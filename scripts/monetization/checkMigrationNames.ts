/** ## Modification Guide: compare active SQL names to the tool-owned journal; archived SQL is never replayed. */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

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

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkMigrationNames.ts")
) {
  const directory = resolve("drizzle/migrations");
  const journal = JSON.parse(readFileSync(resolve(directory, "meta/_journal.json"), "utf8")) as {
    entries: Array<{ tag: string }>;
  };
  const issues = migrationNameIssues(
    readdirSync(directory),
    journal.entries.map((entry) => entry.tag)
  );
  if (issues.length) throw new Error(issues.join("\n"));
  console.log(
    `Migration naming PASS: ${journal.entries.length} active SQL files match the applied journal`
  );
}
