/** ## Modification Guide: execute actual cleanup handler with fake service credentials/Storage only. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as cleanup from "../../supabase/functions/_shared/menu-export-cleanup";
import { runExportCleanup } from "../../supabase/functions/_shared/export-retention";
function setup(settingsError = false) {
  let handler: ((request: Request) => Promise<Response>) | undefined;
  const storage = { list: vi.fn(async () => ({ data: [], error: null })), remove: vi.fn() };
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(async () => ({
      data: [{ key: "exports.retention_days", value: 14, version: 1 }],
      error: settingsError ? "failure" : null,
    })),
  };
  const compiled = ts.transpileModule(
    readFileSync("supabase/functions/purge-menu-exports/index.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  runInNewContext(compiled, {
    exports: {},
    Response,
    Map,
    console: { log: vi.fn(), warn: vi.fn() },
    Deno: {
      serve: (fn: typeof handler) => {
        handler = fn;
      },
      env: {
        get: (key: string) =>
          key === "SUPABASE_SERVICE_ROLE_KEY"
            ? "service-fixture"
            : key === "CRON_SECRET"
              ? "cron-fixture"
              : "https://fixture.example",
      },
    },
    require: (id: string) => {
      if (id.endsWith("/cors")) return { corsHeaders: {} };
      if (id.includes("supabase-js"))
        return { createClient: () => ({ from: () => query, storage: { from: () => storage } }) };
      if (id.includes("menu-export-cleanup")) return cleanup;
      if (id.includes("export-retention")) return { runExportCleanup };
      throw new Error(`Unexpected import ${id}`);
    },
  });
  if (!handler) throw new Error("Handler unavailable");
  return { handler, storage, query };
}
const request = (body: unknown, authorized = true) =>
  new Request("https://fixture.example", {
    method: "POST",
    headers: authorized
      ? { authorization: "Bearer service-fixture", "x-cron-secret": "cron-fixture" }
      : {},
    body: JSON.stringify(body),
  });
describe("purge-menu-exports handler", () => {
  it("defaults to dry-run and reads the named retention setting", async () => {
    const { handler, storage, query } = setup();
    const result = await handler(request({}));
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      dryRun: true,
      retentionDays: 14,
      candidates: 0,
      removed: 0,
      version: "phase10-v1",
    });
    expect(query.eq).toHaveBeenCalledWith("key", "exports.retention_days");
    expect(storage.remove).not.toHaveBeenCalled();
  });
  it("rejects unauthorized callers before reading settings or storage", async () => {
    const { handler, storage, query } = setup();
    expect((await handler(request({}, false))).status).toBe(403);
    expect(query.select).not.toHaveBeenCalled();
    expect(storage.list).not.toHaveBeenCalled();
  });
  it("does not scan or delete if the settings read fails", async () => {
    const { handler, storage } = setup(true);
    expect((await handler(request({ dryRun: false }))).status).toBe(503);
    expect(storage.list).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });
  it("rejects non-boolean dryRun and unexpected fields", async () => {
    for (const body of [{ dryRun: "false" }, { other: true }]) {
      const { handler, storage } = setup();
      expect((await handler(request(body))).status).toBe(400);
      expect(storage.list).not.toHaveBeenCalled();
    }
  });
});
