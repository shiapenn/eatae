/** ## Modification Guide: core isolation guard ensuring neutral payment core has zero platform/runtime dependencies, relative imports only, and no provider names outside types.ts provider definition. */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const CORE_DIR = "supabase/functions/_shared/payments/core";

export const ALLOWED_PROVIDER_NAME_LOCATIONS = new Set([
  "supabase/functions/_shared/payments/core/types.ts:4",
  "supabase/functions/_shared/payments/core/types.ts:7",
  "supabase/functions/_shared/payments/core/types.ts:8",
]);

export function checkCoreIsolation(dir = CORE_DIR): { filesChecked: number } {
  const entries = readdirSync(dir, { withFileTypes: true });
  let count = 0;

  for (const entry of entries) {
    if (entry.isDirectory()) continue; // skip __tests__
    if (!entry.name.endsWith(".ts")) continue;

    const filePath = join(dir, entry.name);
    const content = readFileSync(filePath, "utf8");
    const lines = content.split("\n");
    count++;

    // 1. Check imports: all import specifiers must be relative ("./...")
    const importRegex = /from\s+["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = importRegex.exec(content)) !== null) {
      const specifier = match[1];
      if (!specifier.startsWith("./")) {
        throw new Error(
          `Core isolation violation in ${filePath}: import "${specifier}" must be relative ("./...")`
        );
      }
    }

    // 2. Check no Deno / node: / npm: usage
    lines.forEach((line, idx) => {
      const lineNum = idx + 1;
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
        return; // skip comments
      }

      if (/\bDeno\b/.test(line)) {
        throw new Error(
          `Core isolation violation in ${filePath}:${lineNum}: Deno global forbidden in neutral core`
        );
      }
      if (/["'](?:node:|npm:)/.test(line)) {
        throw new Error(
          `Core isolation violation in ${filePath}:${lineNum}: node: / npm: import forbidden in neutral core`
        );
      }

      // 3. Provider names check: "stripe" or "paddle" outside allowed types definition
      if (/\b(stripe|paddle)\b/i.test(line)) {
        const locationKey = `${filePath}:${lineNum}`;
        if (!ALLOWED_PROVIDER_NAME_LOCATIONS.has(locationKey)) {
          throw new Error(
            `Core isolation violation in ${filePath}:${lineNum}: provider name forbidden in neutral core outside types.ts provider definition: "${trimmed}"`
          );
        }
      }
    });
  }

  return { filesChecked: count };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkCoreIsolation.ts")
) {
  const start = performance.now();
  const res = checkCoreIsolation();
  const duration = (performance.now() - start).toFixed(2);
  console.log(
    `Core isolation guard PASS: ${res.filesChecked} core files verified with zero platform globals (${duration}ms)`
  );
}
