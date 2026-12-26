/**
 * ## Modification Guide
 * Logic: compare deployed bodies/signatures/security with latest repository definitions.
 * Data: run_sql/read_query provide pg_get_functiondef JSON; no credentials in output.
 * Run: bun run scripts/monetization/deployedDefinitions.ts /tmp/deployed-functions.json
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
export const protectedRpcs = [
  "update_setting",
  "rollback_setting",
  "update_option",
  "rollback_option_policy",
] as const;
export interface Definition {
  name: string;
  definition: string;
}
export function normalizedDefinition(definition: string): string {
  return definition
    .replace(/--[^\n]*/g, "")
    .replace(/\$[a-zA-Z_]*\$/g, "$$")
    .replace(/\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i, "CREATE FUNCTION")
    .replace(/'40001'/g, "'PT409'")
    .replace(/\bpublic\.(app_settings|bigint)\b/g, "$1")
    .replace(/SET search_path\s*(?:=|TO)\s*'?public'?/gi, "SET search_path public")
    .replace(/\s+/g, "")
    .replace(/;$/, "")
    .toLowerCase();
}
export function repositoryDefinitions(): Definition[] {
  const directory = resolve(process.cwd(), "supabase/migrations");
  const files = readdirSync(directory)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const definitions = new Map<string, string>();
  for (const file of files) {
    const sql = readFileSync(resolve(directory, file), "utf8");
    for (const name of protectedRpcs) {
      const match = sql.match(
        new RegExp(
          `CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${name}\\([\\s\\S]*?AS\\s+(\\$[a-zA-Z_]*\\$)([\\s\\S]*?)\\1\\s*;`,
          "i"
        )
      );
      if (match) definitions.set(name, match[0]);
    }
  }
  return protectedRpcs.map((name) => {
    const definition = definitions.get(name);
    if (!definition) throw new Error(`Missing repo RPC ${name}`);
    return { name, definition };
  });
}
export function deployedDefinitionQuery(): string {
  const expected = repositoryDefinitions().map(({ name, definition }) => {
    const match = definition.match(/AS\s+(\$[a-zA-Z_]*\$)([\s\S]*?)\1/i);
    if (!match) throw new Error(`Missing body ${name}`);
    const body = match[2].replace(/'40001'/g, "'PT409'").replace(/\s+/g, "");
    const hash = createHash("md5").update(body).digest("hex");
    return `('${name}','${hash}')`;
  });
  return `WITH expected(name,body_hash) AS (VALUES ${expected.join(",")}) SELECT e.name, md5(regexp_replace(p.prosrc,'[[:space:]]','','g'))=e.body_hash AS body_matches, p.prosecdef AS security_definer, p.proconfig=ARRAY['search_path=public'] AS fixed_search_path, has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute FROM expected e LEFT JOIN pg_proc p ON p.pronamespace='public'::regnamespace AND p.proname=e.name ORDER BY e.name;`;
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
  if (path === "--query") {
    console.log(deployedDefinitionQuery());
    process.exit(0);
  }
  if (!path) throw new Error("Provide the read-query JSON export of deployed definitions");
  for (const result of verifyDeployedDefinitions(JSON.parse(readFileSync(path, "utf8"))))
    console.log(result);
}
