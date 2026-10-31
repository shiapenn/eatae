/** Runtime privacy guard; intentionally scans test source as well as production code. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
export const FORBIDDEN_SOURCES = ["ip-api", "fonts.googleapis.com", "fonts.gstatic.com"];
export function externalSourceViolations(root = "."): string[] {
  const files: string[] = [];
  function walk(path: string) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push(full);
    }
  }
  walk(join(root, "src"));
  walk(join(root, "supabase/functions"));
  files.push(join(root, "index.html"));
  return files.flatMap((file) => {
    const text = readFileSync(file, "utf8").toLowerCase();
    return FORBIDDEN_SOURCES.filter((term) => text.includes(term)).map(
      (term) => `${file}: ${term}`
    );
  });
}
if (import.meta.main) {
  const violations = externalSourceViolations();
  if (violations.length) {
    console.error(violations.join("\n"));
    process.exit(1);
  }
  console.log("External IP/font runtime source guard passed");
}
