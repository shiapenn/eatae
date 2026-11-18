/**
 * AW1 guard: validates every client `.from("<table>").select("...")` column and PostgREST
 * embed against `Row` and `Relationships` in `src/integrations/supabase/types.ts`.
 * Fails on missing columns (e.g. `payments.metadata`) or undeclared embeds (no FK).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { PURCHASED_MENU_SELECT } from "@/lib/purchasedMenus";
import { SUBSCRIPTION_PAYMENT_SELECT } from "@/lib/subscriptionRefunds";

interface TableSchema {
  columns: Set<string>;
  relations: Set<string>;
}

function parseTypesTs(src: string): Map<string, TableSchema> {
  const tables = new Map<string, TableSchema>();
  const tablesBlockMatch = src.match(/Tables:\s*\{([\s\S]*?)\n {4}\}\n {4}Views:/);
  if (!tablesBlockMatch) throw new Error("Could not locate Tables block in types.ts");
  const viewsBlockMatch = src.match(/Views:\s*\{([\s\S]*?)\n {4}\}\n {4}Functions:/);

  const parseSection = (block: string) => {
    const tableHeaderRe = /^ {6}([a-z0-9_]+): \{\n {8}Row: \{([\s\S]*?)\n {8}\}/gm;
    let m: RegExpExecArray | null;
    while ((m = tableHeaderRe.exec(block)) !== null) {
      const tableName = m[1];
      const rowBody = m[2];
      const columns = new Set<string>();
      for (const line of rowBody.split("\n")) {
        const colMatch = line.match(/^\s+([a-z0-9_]+):/);
        if (colMatch) columns.add(colMatch[1]);
      }
      const afterRow = block.slice(m.index + m[0].length);
      const nextTableIdx = afterRow.search(/\n {6}[a-z0-9_]+: \{\n {8}Row:/);
      const tableTail = nextTableIdx === -1 ? afterRow : afterRow.slice(0, nextTableIdx);
      const relations = new Set<string>();
      const relRe = /referencedRelation:\s*"([a-z0-9_]+)"/g;
      let rm: RegExpExecArray | null;
      while ((rm = relRe.exec(tableTail)) !== null) {
        relations.add(rm[1]);
      }
      tables.set(tableName, { columns, relations });
    }
  };

  parseSection(tablesBlockMatch[1]);
  if (viewsBlockMatch) parseSection(viewsBlockMatch[1]);
  return tables;
}

export function validateSelectClause(
  tableName: string,
  selectStr: string,
  schema: Map<string, TableSchema>,
  sourceLabel: string
): string[] {
  const errors: string[] = [];
  const table = schema.get(tableName);
  if (!table) {
    return [`${sourceLabel}: unknown table "${tableName}"`];
  }
  const trimmed = selectStr.trim();
  if (!trimmed || trimmed === "*") return errors;

  // Split top-level comma-separated tokens (preserving parentheses in embeds).
  const tokens: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of trimmed) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      tokens.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) tokens.push(current.trim());

  for (const token of tokens) {
    if (!token || token === "*") continue;
    const embedMatch = token.match(/^([a-z0-9_]+)(?:![a-z0-9_]+)?\(([\s\S]*)\)$/);
    if (embedMatch) {
      const relTable = embedMatch[1];
      const innerSelect = embedMatch[2];
      if (!table.relations.has(relTable)) {
        errors.push(
          `${sourceLabel}: ${tableName}.select("${relTable}(...)") has no declared Relationship in types.ts`
        );
      } else {
        errors.push(
          ...validateSelectClause(relTable, innerSelect, schema, `${sourceLabel}->${relTable}`)
        );
      }
      continue;
    }
    const colName = token.split(":").pop()?.trim().split("->")[0]?.trim() ?? "";
    if (colName && colName !== "*" && !table.columns.has(colName)) {
      errors.push(`${sourceLabel}: ${tableName}.select("${colName}") missing in types.ts`);
    }
  }
  return errors;
}

const KNOWN_SELECT_CONSTANTS: Record<string, string> = {
  PURCHASED_MENU_SELECT,
  SUBSCRIPTION_PAYMENT_SELECT,
};

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "__tests__") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.")) out.push(full);
  }
  return out;
}

describe("AW1 client schema & PostgREST embed guard", () => {
  const root = process.cwd();
  const typesSrc = readFileSync(join(root, "src/integrations/supabase/types.ts"), "utf8");
  const schema = parseTypesTs(typesSrc);

  it("every .from().select() column and embed in src/ matches types.ts Row & Relationships", () => {
    const files = walkTs(join(root, "src"));
    const errors: string[] = [];
    const fromSelectRe =
      /\.from\(\s*["']([a-z0-9_]+)["']\s*\)\s*\.select\(\s*(?:(["'`])([\s\S]*?)\2|([A-Z0-9_]+))/g;

    for (const file of files) {
      const rel = relative(root, file).split("\\").join("/");
      if (rel === "src/integrations/supabase/types.ts") continue;
      const src = readFileSync(file, "utf8");
      let m: RegExpExecArray | null;
      while ((m = fromSelectRe.exec(src)) !== null) {
        const tableName = m[1];
        const selectStr = m[3] ?? KNOWN_SELECT_CONSTANTS[m[4] ?? ""];
        if (!selectStr) continue;
        errors.push(...validateSelectClause(tableName, selectStr, schema, rel));
      }
    }

    expect(errors).toEqual([]);
  });

  it("negative proof: catches non-existent payments.metadata column and undeclared payments->billing_subscriptions embed", () => {
    expect(validateSelectClause("payments", "id, metadata", schema, "negative-col")).toEqual([
      'negative-col: payments.select("metadata") missing in types.ts',
    ]);

    expect(
      validateSelectClause("payments", "id, billing_subscriptions(tier)", schema, "negative-embed")
    ).toEqual([
      'negative-embed: payments.select("billing_subscriptions(...)") has no declared Relationship in types.ts',
    ]);
  });
});
