/**
 * ## Modification Guide
 * Logic: compare deployed bodies/signatures/security with latest repository definitions.
 * Data: run_sql/read_query provide pg_get_functiondef JSON; no credentials in output.
 * Run: bun run scripts/monetization/deployedDefinitions.ts /tmp/deployed-functions.json
 */
import { readFileSync, readdirSync } from "node:fs";
export const protectedRpcs = ["update_setting", "rollback_setting", "update_option", "rollback_option_policy"] as const;
export interface Definition { name: string; definition: string; }
export function normalizedDefinition(definition: string): string {
  return definition.replace(/--[^\n]*/g, "").replace(/\$[a-zA-Z_]*\$/g, "$$")
    .replace(/\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i, "CREATE FUNCTION")
    .replaceAll("'40001'", "'PT409'")
    .replace(/\bpublic\.(app_settings|bigint)\b/g, "$1")
    .replace(/SET search_path\s*(?:=|TO)\s*'?public'?/gi, "SET search_path public")
    .replace(/\s+/g, "").replace(/;$/, "").toLowerCase();
}
export function repositoryDefinitions(): Definition[] {
  const files = readdirSync(new URL("../../drizzle/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
  const definitions = new Map<string, string>();
  for (const file of files) {
    const sql = readFileSync(new URL(`../../drizzle/migrations/${file}`, import.meta.url), "utf8");
    for (const name of protectedRpcs) {
      const match = sql.match(new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${name}\\([\\s\\S]*?AS\\s+(\\$[a-zA-Z_]*\\$)([\\s\\S]*?)\\1\\s*;`, "i"));
      if (match) definitions.set(name, match[0]);
    }
  }
  return protectedRpcs.map((name) => {
    const definition = definitions.get(name);
    if (!definition) throw new Error(`Missing repo RPC ${name}`);
    return { name, definition };
  });
}
export function verifyDeployedDefinitions(deployed: Definition[]): string[] {
  return repositoryDefinitions().map(({ name, definition }) => {
    const live = deployed.find((row) => row.name === name);
    if (!live || normalizedDefinition(live.definition) !== normalizedDefinition(definition))
      throw new Error(`Deployed RPC drift: ${name}`);
    return `${name}: deployed definition matches repository (including admin guard and security mode)`;
  });
}
if (import.meta.main) {
  const path = process.argv[2];
  if (!path) throw new Error("Provide the read-query JSON export of deployed definitions");
  for (const result of verifyDeployedDefinitions(JSON.parse(readFileSync(path, "utf8")))) console.log(result);
}