/** ## Modification Guide: exercise real export authorizer and before-download sequencing, no markup assertions. */
import { describe, expect, it, vi } from "vitest";
import { MenuRepository } from "../../supabase/functions/_shared/menu-repository";
import { authorizeMenuExport } from "../../supabase/functions/_shared/export-authorization";
import { runAuthorizedExport } from "../lib/pdf/authorizedExport";
function repo(paid: boolean, subscriber = false) {
  const repository = new MenuRepository("https://example.invalid", "test-only");
  repository.menu = vi.fn(async () => ({
    id: "menu",
    ownerId: "owner",
    isShared: true,
    status: "saved" as const,
  }));
  repository.settings = vi.fn(
    async () =>
      new Map([
        [
          "offers.subscription.enabled",
          { key: "offers.subscription.enabled", value: true, version: 1 },
        ],
        ["offers.menu_pass.enabled", { key: "offers.menu_pass.enabled", value: false, version: 1 }],
      ])
  );
  repository.purchase = vi.fn(async () =>
    paid ? { userId: "owner", menuId: "menu", status: "paid" as const } : null
  );
  repository.subscription = vi.fn(async () =>
    subscriber
      ? { tier: "home_chef" as const, status: "active" as const, currentPeriodEnd: null }
      : null
  );
  vi.spyOn(repository, "request").mockResolvedValue({ allowed: true, used: 1, quota: 10 });
  return repository;
}
describe("Phase 2 pre-download export authorization", () => {
  it("existing Menu Pass allows unlimited exports with new sales off and never consumes weekly quota", async () => {
    const repository = repo(true);
    expect(await authorizeMenuExport(repository, "owner", "menu")).toEqual({
      status: 200,
      body: { allowed: true, quota_mode: "unlimited" },
    });
    const paths = vi.mocked(repository.request).mock.calls.map(([path]) => path);
    expect(paths).not.toContain("rpc/consume_usage_quota_for");
    expect(paths).toEqual(["rpc/use_pdf_export_for"]);
    const body = JSON.parse(String(vi.mocked(repository.request).mock.calls[0][1]?.body));
    expect(body).toMatchObject({
      p_user: "owner",
      p_menu: "menu",
      p_menu_pass: true,
      p_consume: false,
    });
    expect(body.p_export_key).toMatch(/^authorize-menu-export:[0-9a-f-]{36}$/);
  });
  it("free owner cannot export and consumes no quota", async () => {
    const repository = repo(false);
    expect((await authorizeMenuExport(repository, "owner", "menu")).status).toBe(403);
    expect(repository.request).not.toHaveBeenCalled();
  });
  it("shared viewer cannot use an owner's purchase", async () => {
    const repository = repo(true);
    expect((await authorizeMenuExport(repository, "other", "menu")).status).toBe(403);
    expect(repository.purchase).not.toHaveBeenCalled();
  });
  it("subscriber atomically consumes quota using the verified viewer before export", async () => {
    const repository = repo(false, true);
    expect((await authorizeMenuExport(repository, "owner", "menu")).status).toBe(200);
    const [path, init] = vi.mocked(repository.request).mock.calls[0];
    expect(path).toBe("rpc/use_pdf_export_for");
    expect(JSON.parse(String(init?.body))).toMatchObject({ p_user: "owner", p_consume: true });
  });
  it("quota exhaustion denies before download", async () => {
    const repository = repo(false, true);
    vi.mocked(repository.request).mockResolvedValue({ allowed: false, used: 10, quota: 10 });
    const render = vi.fn(async () => {});
    expect(
      await runAuthorizedExport(
        async () => (await authorizeMenuExport(repository, "owner", "menu")).body.allowed,
        render
      )
    ).toBe(false);
    expect(render).not.toHaveBeenCalled();
  });
  it("authorization outage cannot start a download", async () => {
    const render = vi.fn(async () => {});
    const authorize = vi.fn(async () => {
      throw new Error("outage");
    });
    await expect(runAuthorizedExport(authorize, render)).rejects.toThrow("outage");
    expect(render).not.toHaveBeenCalled();
  });
  it("quota transport failure propagates rather than granting export", async () => {
    const repository = repo(false, true);
    vi.mocked(repository.request).mockRejectedValue(new Error("unavailable"));
    await expect(authorizeMenuExport(repository, "owner", "menu")).rejects.toThrow("unavailable");
  });
  it("successful authorization finishes before download", async () => {
    const order: string[] = [];
    expect(
      await runAuthorizedExport(
        async () => {
          order.push("authorize");
          return true;
        },
        async () => {
          order.push("download");
        }
      )
    ).toBe(true);
    expect(order).toEqual(["authorize", "download"]);
  });
  it("an approved subscriber export is logged once as a non-Menu-Pass export after quota", async () => {
    const repository = repo(false, true);
    expect((await authorizeMenuExport(repository, "owner", "menu")).status).toBe(200);
    const calls = vi.mocked(repository.request).mock.calls;
    // Credit and log are ONE database call (one transaction), never two writes.
    expect(calls.map(([path]) => path)).toEqual(["rpc/use_pdf_export_for"]);
    expect(JSON.parse(String(calls[0][1]?.body))).toMatchObject({
      p_menu_pass: false,
      p_consume: true,
    });
  });
  it("quota denial logs nothing", async () => {
    const repository = repo(false, true);
    vi.mocked(repository.request).mockResolvedValue({ allowed: false, used: 10, quota: 10 });
    expect((await authorizeMenuExport(repository, "owner", "menu")).status).toBe(429);
    expect(vi.mocked(repository.request).mock.calls.map(([path]) => path)).toEqual([
      "rpc/use_pdf_export_for",
    ]);
  });
  it("a log outage fails closed instead of allowing an uncounted export", async () => {
    const repository = repo(true);
    vi.mocked(repository.request).mockRejectedValue(new Error("unavailable"));
    await expect(authorizeMenuExport(repository, "owner", "menu")).rejects.toThrow(
      "export_use_unavailable"
    );
  });
  it("forced log-write failure: the export fails, no separate credit call is made and retries reuse one key", async () => {
    const repository = repo(false, true);
    // The database rolls back the credit when the log insert fails (see export-credit DB suite).
    vi.mocked(repository.request).mockRejectedValue(new Error("export_log_unavailable"));
    const render = vi.fn(async () => {});
    await expect(
      runAuthorizedExport(
        async () => (await authorizeMenuExport(repository, "owner", "menu")).body.allowed,
        render
      )
    ).rejects.toThrow("export_use_unavailable");
    expect(render).not.toHaveBeenCalled();
    const calls = vi.mocked(repository.request).mock.calls;
    expect(calls.map(([path]) => path)).toEqual([
      "rpc/use_pdf_export_for",
      "rpc/use_pdf_export_for",
    ]);
    const keys = calls.map(([, init]) => JSON.parse(String(init?.body)).p_export_key);
    expect(new Set(keys).size).toBe(1);
  });
});
