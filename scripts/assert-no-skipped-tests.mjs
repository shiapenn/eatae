// Fails when a vitest JSON report contains any skipped/pending/todo test or skipped file.
// Used by the browser regression job so a skipped browser check is an error, not a pass.
import { readFileSync } from "node:fs";
const report = JSON.parse(readFileSync(process.argv[2], "utf8"));
const skipped = report.testResults.flatMap((file) =>
  file.assertionResults
    .filter((t) => t.status !== "passed" && t.status !== "failed")
    .map((t) => `${file.name}: ${t.fullName} (${t.status})`)
);
const empty = report.testResults.filter((f) => f.assertionResults.length === 0).map((f) => f.name);
if (skipped.length || empty.length || report.numTotalTests === 0) {
  console.error("Skipped browser tests are not allowed:\n" + [...skipped, ...empty].join("\n"));
  process.exit(1);
}
console.log(`No skipped tests: ${report.numPassedTests}/${report.numTotalTests} passed.`);
