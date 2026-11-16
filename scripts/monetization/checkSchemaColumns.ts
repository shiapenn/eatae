/**
 * ## Modification Guide
 * Policy: CI guard verifying every `.from("<table>")` chain's `.select`/`.insert`/`.update`/`.upsert`/
 * `.eq`/`.neq`/`.in`/`.order` column names in `supabase/functions/**` (non-test) against
 * `Database["public"]["Tables"]` in `src/integrations/supabase/types.ts`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export interface SchemaColumnViolation {
  file: string;
  table: string;
  op: string;
  column: string;
  key: string;
}

export const SCHEMA_COLUMN_BASELINE = new Set<string>([
  "supabase/functions/create-checkout/index.ts|saved_menus|select|title",
  "supabase/functions/manage-subscription/index.ts|catalog_prices|eq|tier",
  "supabase/functions/manage-subscription/index.ts|catalog_prices|eq|billing_cycle",
]);

export function parseDatabaseTables(
  typesPath = "src/integrations/supabase/types.ts"
): Map<string, Set<string>> {
  const src = readFileSync(typesPath, "utf8");
  const tablesMatch = src.match(/Tables:\s*\{([\s\S]*?)\n\s{4}\}\n\s{4}Views:/);
  if (!tablesMatch) {
    throw new Error(`Could not locate Tables block in ${typesPath}`);
  }
  const map = new Map<string, Set<string>>();
  const tableRe = /\n\s{6}([a-zA-Z0-9_]+):\s*\{\s*\n\s{8}Row:\s*\{([\s\S]*?)\n\s{8}\}/g;
  let m: RegExpExecArray | null;
  while ((m = tableRe.exec(tablesMatch[1])) !== null) {
    const cols = new Set<string>();
    for (const line of m[2].split("\n")) {
      const cm = line.match(/^\s{10}([a-zA-Z0-9_]+):/);
      if (cm) cols.add(cm[1]);
    }
    map.set(m[1], cols);
  }
  return map;
}

function isExcluded(path: string): boolean {
  return (
    /(?:^|\/)__tests__\//.test(path) ||
    /\.(?:test|spec)\.[tj]sx?$/.test(path) ||
    /(?:^|\/)fixtures\//.test(path)
  );
}

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (isExcluded(full)) continue;
    if (statSync(full).isDirectory()) walkTs(full, out);
    else if (full.endsWith(".ts")) out.push(full);
  }
  return out;
}

export function scanSchemaColumns(
  root = "supabase/functions",
  typesPath = "src/integrations/supabase/types.ts"
): {
  filesChecked: number;
  allViolations: SchemaColumnViolation[];
  newViolations: SchemaColumnViolation[];
} {
  const tables = parseDatabaseTables(typesPath);
  const absRoot = resolve(root);
  const files = walkTs(absRoot);
  const allViolations: SchemaColumnViolation[] = [];

  for (const absFile of files) {
    const rel = relative(process.cwd(), absFile).replace(/\\/g, "/");
    const src = readFileSync(absFile, "utf8");
    const fromRe = /\.from\(\s*["']([a-zA-Z0-9_]+)["']\s*\)/g;
    const matches = [...src.matchAll(fromRe)];
    for (let idx = 0; idx < matches.length; idx++) {
      const fm = matches[idx];
      const table = fm[1];
      const cols = tables.get(table);
      const start = (fm.index ?? 0) + fm[0].length;
      const nextFrom =
        idx + 1 < matches.length ? (matches[idx + 1].index ?? src.length) : src.length;
      const semi = src.indexOf(";", start);
      const end = semi !== -1 ? Math.min(semi, nextFrom) : nextFrom;
      const chain = src.slice(start, end);

      const record = (op: string, column: string) => {
        if (!cols || !cols.has(column)) {
          allViolations.push({
            file: rel,
            table,
            op,
            column,
            key: `${rel}|${table}|${op}|${column}`,
          });
        }
      };

      const sel = chain.match(/\.select\(\s*["']([^"']+)["']\s*\)/);
      if (sel && sel[1] !== "*") {
        for (const raw of sel[1].split(",")) {
          const col = raw.trim().split(/[\s:(]/)[0];
          if (col && col !== "*") record("select", col);
        }
      }

      for (const op of ["eq", "neq", "in", "order"]) {
        const opRe = new RegExp(`\\.${op}\\(\\s*["']([a-zA-Z0-9_]+)["']`, "g");
        let om: RegExpExecArray | null;
        while ((om = opRe.exec(chain)) !== null) {
          record(op, om[1]);
        }
      }

      for (const mut of ["insert", "update", "upsert"]) {
        const mutRe = new RegExp(`\\.${mut}\\(\\s*\\{([\\s\\S]*?)\\}`, "g");
        let mm: RegExpExecArray | null;
        while ((mm = mutRe.exec(chain)) !== null) {
          for (const km of mm[1].matchAll(/(?:^|[,\n])\s*([a-zA-Z0-9_]+)\s*:/g)) {
            record(mut, km[1]);
          }
        }
      }
    }
  }

  const newViolations = allViolations.filter((v) => !SCHEMA_COLUMN_BASELINE.has(v.key));
  return { filesChecked: files.length, allViolations, newViolations };
}

if (import.meta.main) {
  const t0 = performance.now();
  const res = scanSchemaColumns();
  const ms = (performance.now() - t0).toFixed(1);
  if (res.newViolations.length > 0) {
    console.error("Schema column guard FAILED. New unknown table/column references:");
    for (const v of res.newViolations) {
      console.error(`  - ${v.key}`);
    }
    process.exit(1);
  }
  console.log(
    `Schema column guard PASS: ${res.filesChecked} files checked, ${res.allViolations.length} baselined, 0 new violations (${ms}ms)`
  );
}
