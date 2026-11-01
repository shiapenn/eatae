/** ## Modification Guide: execute actual cleanup handler with a fake single-use code store and Storage only. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as cleanup from "../../supabase/functions/_shared/menu-export-cleanup";
import { runExportCleanup } from "../../supabase/functions/_shared/export-retention";
const VALID = "a".repeat(64);
function setup(settingsError = false) {
  let handler: ((request: Request) => Promise<Response>) | undefined;
  const storage = { list: vi.fn(async () => ({ data: [], error: null })), remove: vi.fn() };
  const codes = new Set([VALID]);
  const rpc = vi.fn(async (name: string, args: { p_code: string }) =>
    name === "consume_export_cleanup_code"
      ? { data: codes.delete(args.p_code), error: null }
      : { data: null, error: "unexpected" }
  );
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
          key === "SUPABASE_SERVICE_ROLE_KEY" ? "service-fixture" : "https://fixture.example",
      },
    },
    require: (id: string) => {
      if (id.endsWith("/cors")) return { corsHeaders: {} };
      if (id.includes("supabase-js"))
        return {
          createClient: () => ({ from: () => query, rpc, storage: { from: () => storage } }),
        };
      if (id.includes("menu-export-cleanup")) return cleanup;
      if (id.includes("export-retention")) return { runExportCleanup };
      throw new Error(`Unexpected import ${id}`);
    },
  });
  if (!handler) throw new Error("Handler unavailable");
  return { handler, storage, query, rpc };
}
const request = (body: unknown, code: string | null = VALID, auth = "Bearer anon-jwt") =>
  new Request("https://fixture.example", {
    method: "POST",
    headers: { authorization: auth, ...(code === null ? {} : { "x-cleanup-code": code }) },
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
      version: "phase10-v4",
    });
    expect(query.eq).toHaveBeenCalledWith("key", "exports.retention_days");
    expect(storage.remove).not.toHaveBeenCalled();
  });
  it("accepts a valid code once; replay, forged, malformed and missing codes get the same 403", async () => {
    const { handler, storage, query } = setup();
    expect((await handler(request({ dry_run: true }))).status).toBe(200);
    expect(query.select).toHaveBeenCalledTimes(1);
    const scans = storage.list.mock.calls.length;
    const bodies = new Set<string>();
    for (const code of [VALID, "b".repeat(64), "short", null]) {
      const response = await handler(request({}, code));
      expect(response.status).toBe(403);
      bodies.add(await response.text());
    }
    expect(bodies.size).toBe(1);
    expect(query.select).toHaveBeenCalledTimes(1);
    expect(storage.list).toHaveBeenCalledTimes(scans);
  });
  it("rejects a valid code without a bearer token and when the code check fails", async () => {
    const { handler, rpc, storage } = setup();
    expect((await handler(request({}, VALID, ""))).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockImplementationOnce(async () => ({ data: null, error: "unavailable" }));
    expect((await handler(request({}))).status).toBe(403);
    expect(storage.list).not.toHaveBeenCalled();
  });
  it("dry_run=true reports counts without deleting", async () => {
    const { handler, storage } = setup();
    const result = await handler(request({ dry_run: true }));
    expect(await result.json()).toMatchObject({ dryRun: true, candidates: 0, removed: 0 });
    expect(storage.remove).not.toHaveBeenCalled();
  });
  it("does not scan or delete if the settings read fails", async () => {
    const { handler, storage } = setup(true);
    expect((await handler(request({ dry_run: false }))).status).toBe(503);
    expect(storage.list).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });
  it("rejects non-boolean dry_run and unexpected fields", async () => {
    for (const body of [{ dry_run: "false" }, { dryRun: false }, { other: true }]) {
      const { handler, storage } = setup();
      expect((await handler(request(body))).status).toBe(400);
      expect(storage.list).not.toHaveBeenCalled();
    }
  });
});
