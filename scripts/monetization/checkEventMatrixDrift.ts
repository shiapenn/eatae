/** ## Modification Guide: drift guard comparing apply_payment_event SQL WHEN branches directly against DB_HANDLED_EVENT_TYPES in neutral core types.ts (under Node/Bun, parsing text without Deno runtime imports). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const MIGRATION_0038_PATH = "supabase/migrations/20261223000000_baseline.sql";
const TYPES_PATH = "supabase/functions/_shared/payments/core/types.ts";

export function extractDbHandledEventTypesFromTypesFile(filePath = TYPES_PATH): string[] {
  const content = readFileSync(filePath, "utf8");
  const blockMatch = content.match(
    /export const DB_HANDLED_EVENT_TYPES\s*=\s*\[([\s\S]*?)\]\s*as const/
  );
  if (!blockMatch) {
    throw new Error(`Could not locate DB_HANDLED_EVENT_TYPES block in ${filePath}`);
  }
  const typeMatches = Array.from(blockMatch[1].matchAll(/"([^"]+)"/g)).map((m) => m[1]);
  return typeMatches;
}

export function extractSqlHandledEventTypes(sqlContent: string): string[] {
  // 1. Slice SQL strictly to public.apply_payment_event body
  const fnStartMatch = sqlContent.match(
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.apply_payment_event\b/i
  );
  if (!fnStartMatch || fnStartMatch.index === undefined) {
    throw new Error("Could not find start of public.apply_payment_event in SQL");
  }
  const fnStart = fnStartMatch.index;
  const fnEnd = sqlContent.indexOf("$$;", fnStart);
  if (fnEnd === -1) {
    throw new Error("Could not find end ($$;) of public.apply_payment_event in SQL");
  }
  const fnBody = sqlContent.slice(fnStart, fnEnd);

  // 2. Extract WHEN branches
  const whenRegex = /WHEN\s+((?:'[^']+'(?:\s*,\s*)?)+)\s+THEN/g;
  const eventTypes: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = whenRegex.exec(fnBody)) !== null) {
    const rawBranch = match[1];
    const branchTypes = Array.from(rawBranch.matchAll(/'([^']+)'/g)).map((m) => m[1]);
    for (const t of branchTypes) {
      if (t !== "unknown") {
        eventTypes.push(t);
      }
    }
  }

  return eventTypes;
}

export function checkEventMatrixDrift(
  sqlPath = MIGRATION_0038_PATH,
  typesPath = TYPES_PATH
): { sqlTypes: string[]; contractTypes: string[] } {
  const sqlContent = readFileSync(sqlPath, "utf8");
  const sqlTypes = extractSqlHandledEventTypes(sqlContent);
  const contractTypes = extractDbHandledEventTypesFromTypesFile(typesPath);

  // Compare lengths and elements
  const missingInContract = sqlTypes.filter((t) => !contractTypes.includes(t));
  const missingInSql = contractTypes.filter((t) => !sqlTypes.includes(t));

  if (missingInContract.length > 0 || missingInSql.length > 0) {
    const errs: string[] = [];
    if (missingInContract.length > 0) {
      errs.push(
        `SQL handles events not in DB_HANDLED_EVENT_TYPES: ${missingInContract.join(", ")}`
      );
    }
    if (missingInSql.length > 0) {
      errs.push(`DB_HANDLED_EVENT_TYPES contains events not in SQL: ${missingInSql.join(", ")}`);
    }
    throw new Error(`Event matrix drift detected:\n${errs.join("\n")}`);
  }

  return { sqlTypes, contractTypes };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkEventMatrixDrift.ts")
) {
  const start = performance.now();
  const res = checkEventMatrixDrift();
  const duration = (performance.now() - start).toFixed(2);
  console.log(
    `Event matrix drift guard PASS: ${res.sqlTypes.length} SQL WHEN branches match DB_HANDLED_EVENT_TYPES exactly (${duration}ms)`
  );
}
