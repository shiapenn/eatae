/**
 * ## Modification Guide
 * Policy: guards `create-checkout` and `manage-subscription` Supabase column references against
 * `src/integrations/supabase/types.ts` and enforces the shared `{ code, reference }` error contract.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Constants } from "@/integrations/supabase/types";
import { readServiceFailure } from "@/lib/serviceErrors";
import { unhandledErrorResponse } from "../../supabase/functions/_shared/failure";

function extractTableColumnsFromTypes(table: string): Set<string> {
  const src = readFileSync("src/integrations/supabase/types.ts", "utf8");
  const re = new RegExp(
    `\\n\\s{6}${table}:\\s*\\{\\s*\\n\\s{8}Row:\\s*\\{([\\s\\S]*?)\\n\\s{8}\\}`
  );
  const match = src.match(re);
  if (!match) throw new Error(`Table ${table} not found in src/integrations/supabase/types.ts`);
  const cols = new Set<string>();
  for (const line of match[1].split("\n")) {
    const cm = line.match(/^\s{10}([a-zA-Z0-9_]+):/);
    if (cm) cols.add(cm[1]);
  }
  return cols;
}

function assertFileTableSelectsValid(filePath: string) {
  const src = readFileSync(filePath, "utf8");
  const chainRe = /\.from\(\s*["']([a-zA-Z0-9_]+)["']\s*\)([\s\S]*?);/g;
  let m: RegExpExecArray | null;
  while ((m = chainRe.exec(src)) !== null) {
    const [, table, chain] = m;
    const cols = extractTableColumnsFromTypes(table);
    const sel = chain.match(/\.select\(\s*["']([^"']+)["']\s*\)/);
    if (sel && sel[1] !== "*") {
      for (const raw of sel[1].split(",")) {
        const col = raw.trim().split(/[\s:(]/)[0];
        if (col && col !== "*") {
          expect(cols.has(col), `${filePath}: ${table}.select("${col}") missing in types.ts`).toBe(
            true
          );
        }
      }
    }
    for (const op of ["eq", "neq", "in", "order"]) {
      const opRe = new RegExp(`\\.${op}\\(\\s*["']([a-zA-Z0-9_]+)["']`, "g");
      let om: RegExpExecArray | null;
      while ((om = opRe.exec(chain)) !== null) {
        expect(cols.has(om[1]), `${filePath}: ${table}.${op}("${om[1]}") missing in types.ts`).toBe(
          true
        );
      }
    }
  }
}

describe("create-checkout & manage-subscription schema columns", () => {
  it("all .from() .select()/.eq()/.in() columns exist in src/integrations/supabase/types.ts", () => {
    assertFileTableSelectsValid("supabase/functions/create-checkout/index.ts");
    assertFileTableSelectsValid("supabase/functions/manage-subscription/index.ts");
  });

  it("negative proof: detects non-existent saved_menus.title column", () => {
    const savedMenusCols = extractTableColumnsFromTypes("saved_menus");
    expect(savedMenusCols.has("menu_name")).toBe(true);
    expect(savedMenusCols.has("title")).toBe(false);

    const catalogPricesCols = extractTableColumnsFromTypes("catalog_prices");
    expect(catalogPricesCols.has("product_key")).toBe(true);
    expect(catalogPricesCols.has("cycle")).toBe(true);
    expect(catalogPricesCols.has("tier")).toBe(false);
    expect(catalogPricesCols.has("billing_cycle")).toBe(false);
  });

  it("validates saved_menus.status literals in create-checkout against Enums.menu_status (and rejects 'active')", () => {
    const allowedMenuStatuses = new Set<string>(Constants.public.Enums.menu_status);
    expect([...allowedMenuStatuses]).toEqual(["draft", "saved", "deleted"]);

    const src = readFileSync("supabase/functions/create-checkout/index.ts", "utf8");
    const menuBlock = src.match(/\.from\(\s*["']saved_menus["']\s*\)([\s\S]*?);/);
    expect(menuBlock).not.toBeNull();
    const chain = menuBlock![1];
    expect(chain).toContain('.in("status", ["draft", "saved"])');
    expect(chain).toContain('.is("deleted_at", null)');

    const fakeValidateMenuStatus = (statuses: string[]) => {
      for (const s of statuses) {
        if (!allowedMenuStatuses.has(s)) {
          throw new Error(`invalid input value for enum menu_status: "${s}"`);
        }
      }
    };
    expect(() => fakeValidateMenuStatus(["draft", "saved"])).not.toThrow();
    expect(() => fakeValidateMenuStatus(["active"])).toThrow(
      'invalid input value for enum menu_status: "active"'
    );
  });
});

describe("edge function { code, reference } error contract", () => {
  it("unhandledErrorResponse logs 10-hex reference and readServiceFailure preserves it without inventing C-...", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = unhandledErrorResponse("create-checkout", new Error("db_boom"), {
        "Access-Control-Allow-Origin": "*",
      });
      expect(res.status).toBe(500);
      const body = await res.clone().json();
      expect(body.code).toBe("billing_unavailable");
      expect(body.reference).toMatch(/^[A-F0-9]{10}$/);
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0][0]).toContain(body.reference);

      const failure = await readServiceFailure({ context: res }, null);
      expect(failure.reference).toBe(body.reference);
      expect(failure.reference.startsWith("C-")).toBe(false);
    } finally {
      errSpy.mockRestore();
    }
  });
});
