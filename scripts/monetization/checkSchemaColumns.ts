/**
 * ## Modification Guide
 * Policy: CI guard verifying every `.from("<table>")` chain's `.select`/`.insert`/`.update`/`.upsert`/
 * `.eq`/`.neq`/`.in`/`.is`/`.order` column names and enum string literals in `supabase/functions/**`
 * (non-test) against `Database["public"]["Tables"]` and `Database["public"]["Enums"]` in
 * `src/integrations/supabase/types.ts`.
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

export const SCHEMA_COLUMN_BASELINE = new Set<string>([]);

export interface ParsedDatabaseSchema {
  tables: Map<string, Set<string>>;
  enums: Map<string, Set<string>>;
  columnEnums: Map<string, Map<string, string>>;
}

export function parseDatabaseSchema(
  typesPath = "src/integrations/supabase/types.ts"
): ParsedDatabaseSchema {
  const src = readFileSync(typesPath, "utf8");
  const enumsMatch = src.match(/Enums:\s*\{([\s\S]*?)\n\s{4}\}\n\s{4}CompositeTypes:/);
  const enums = new Map<string, Set<string>>();
  if (enumsMatch) {
    for (const line of enumsMatch[1].split("\n")) {
      const em = line.match(/^\s{6}([a-zA-Z0-9_]+):\s*(.+)$/);
      if (em) {
        const vals = new Set<string>();
        for (const vm of em[2].matchAll(/"([^"]+)"/g)) {
          vals.add(vm[1]);
        }
        if (vals.size > 0) enums.set(em[1], vals);
      }
    }
  }

  const tablesMatch = src.match(/Tables:\s*\{([\s\S]*?)\n\s{4}\}\n\s{4}Views:/);
  if (!tablesMatch) {
    throw new Error(`Could not locate Tables block in ${typesPath}`);
  }
  const tables = new Map<string, Set<string>>();
  const columnEnums = new Map<string, Map<string, string>>();
  const tableRe = /\n\s{6}([a-zA-Z0-9_]+):\s*\{\s*\n\s{8}Row:\s*\{([\s\S]*?)\n\s{8}\}/g;
  let m: RegExpExecArray | null;
  while ((m = tableRe.exec(tablesMatch[1])) !== null) {
    const cols = new Set<string>();
    const colEnumMap = new Map<string, string>();
    for (const line of m[2].split("\n")) {
      const cm = line.match(/^\s{10}([a-zA-Z0-9_]+):\s*(.+)$/);
      if (cm) {
        cols.add(cm[1]);
        const enumRef = cm[2].match(/Database\["public"\]\["Enums"\]\["([a-zA-Z0-9_]+)"\]/);
        if (enumRef) {
          colEnumMap.set(cm[1], enumRef[1]);
        }
      }
    }
    tables.set(m[1], cols);
    if (colEnumMap.size > 0) columnEnums.set(m[1], colEnumMap);
  }
  return { tables, enums, columnEnums };
}

export function parseDatabaseTables(
  typesPath = "src/integrations/supabase/types.ts"
): Map<string, Set<string>> {
  return parseDatabaseSchema(typesPath).tables;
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
  const { tables, enums, columnEnums } = parseDatabaseSchema(typesPath);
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
      const colEnums = columnEnums.get(table);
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

      const checkEnumLiteral = (op: string, column: string, literal: string) => {
        const enumName = colEnums?.get(column);
        if (!enumName) return;
        const allowed = enums.get(enumName);
        if (allowed && !allowed.has(literal)) {
          allViolations.push({
            file: rel,
            table,
            op: `${op}_enum`,
            column: `${column}=${literal}`,
            key: `${rel}|${table}|${op}_enum|${column}=${literal}`,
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

      for (const op of ["eq", "neq", "in", "is", "order"]) {
        const opRe = new RegExp(`\\.${op}\\(\\s*["']([a-zA-Z0-9_]+)["']`, "g");
        let om: RegExpExecArray | null;
        while ((om = opRe.exec(chain)) !== null) {
          record(op, om[1]);
        }
      }

      for (const op of ["eq", "neq", "is"]) {
        const litRe = new RegExp(
          `\\.${op}\\(\\s*["']([a-zA-Z0-9_]+)["']\\s*,\\s*["']([^"']+)["']\\s*\\)`,
          "g"
        );
        let lm: RegExpExecArray | null;
        while ((lm = litRe.exec(chain)) !== null) {
          checkEnumLiteral(op, lm[1], lm[2]);
        }
      }

      const inRe = /\.in\(\s*["']([a-zA-Z0-9_]+)["']\s*,\s*\[([^\]]*)\]\s*\)/g;
      let inm: RegExpExecArray | null;
      while ((inm = inRe.exec(chain)) !== null) {
        for (const vm of inm[2].matchAll(/["']([^"']+)["']/g)) {
          checkEnumLiteral("in", inm[1], vm[1]);
        }
      }

      for (const mut of ["insert", "update", "upsert"]) {
        const mutRe = new RegExp(`\\.${mut}\\(\\s*\\{([\\s\\S]*?)\\}`, "g");
        let mm: RegExpExecArray | null;
        while ((mm = mutRe.exec(chain)) !== null) {
          for (const km of mm[1].matchAll(/(?:^|[,\n])\s*([a-zA-Z0-9_]+)\s*:\s*([^,\n}]+)/g)) {
            record(mut, km[1]);
            const strVal = km[2].trim().match(/^["']([^"']+)["']$/);
            if (strVal) {
              checkEnumLiteral(mut, km[1], strVal[1]);
            }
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
    console.error("Schema column guard FAILED. New unknown table/column/enum references:");
    for (const v of res.newViolations) {
      console.error(`  - ${v.key}`);
    }
    process.exit(1);
  }
  console.log(
    `Schema column guard PASS: ${res.filesChecked} files checked, ${res.allViolations.length} baselined, 0 new violations (${ms}ms)`
  );
}
