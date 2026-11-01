/** ## Modification Guide: behavioral tests for real payment/storage helpers and resolver; no hosted writes. */
import { describe, expect, it, vi } from "vitest";
import {
  persistPaidPurchase,
  purchaseTitleSnapshot,
} from "../../supabase/functions/_shared/payments/menu-persistence";
import {
  exportPathMenu,
  listExportObjects,
  orphanExportObjects,
  removeExportObjects,
  cleanupCodeAuthorized,
  type ExportStorage,
} from "../../supabase/functions/_shared/menu-export-cleanup";
import {
  createAccessResolver,
  type AccessRepository,
} from "../../supabase/functions/_shared/resolver";

const user = "a9000000-0000-4000-8000-000000000001",
  menu = "b9000000-0000-4000-8000-000000000001";
describe("phase9 lifecycle purchase resilience", () => {
  for (const mode of ["insert", "update"])
    it(`${mode} retries 23503 detached and keeps the paid title`, async () => {
      const write = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: { code: "23503" } })
        .mockResolvedValueOnce({ data: [{ id: "purchase", status: "paid" }], error: null });
      const warn = vi.fn();
      const result = await persistPaidPurchase(
        { menu_id: menu, status: "paid", menu_title_snapshot: "Original title" },
        write,
        warn
      );
      expect(write).toHaveBeenNthCalledWith(2, {
        menu_id: null,
        status: "paid",
        menu_title_snapshot: "Original title",
      });
      expect(result.data?.[0].status).toBe("paid");
      expect(warn).toHaveBeenCalledOnce();
    });
  it("does not detach on service errors", async () => {
    const write = vi.fn().mockResolvedValue({ data: null, error: { code: "503" } });
    expect((await persistPaidPurchase({ menu_id: menu }, write)).error?.code).toBe("503");
    expect(write).toHaveBeenCalledOnce();
  });
  it("preserves an existing snapshot and falls back to checkout metadata for a purged menu", () => {
    expect(purchaseTitleSnapshot("Original", { menu_name: "Renamed" })).toBe("Original");
    expect(purchaseTitleSnapshot(null, null, { menu_title_snapshot: "Checkout title" })).toBe(
      "Checkout title"
    );
  });
  it("records paid without changing its menu link when the menu was only soft deleted", async () => {
    const write = vi
      .fn()
      .mockResolvedValue({ data: [{ id: "purchase", status: "paid" }], error: null });
    await persistPaidPurchase({ menu_id: menu, status: "paid" }, write);
    expect(write).toHaveBeenCalledExactlyOnceWith({ menu_id: menu, status: "paid" });
  });
});

describe("phase9 export cleanup", () => {
  it("maps only the UUID user/menu/file convention", () => {
    expect(exportPathMenu(`${user}/${menu}/menu_pdf_hash.pdf`)).toEqual({
      userId: user,
      menuId: menu,
    });
    expect(exportPathMenu("unknown/file.pdf")).toBeNull();
    expect(exportPathMenu(`${user}/${menu}/../file.pdf`)).toBeNull();
  });
  it("keeps deleted-but-existing menus and skips unmapped files", async () => {
    const old = "b9000000-0000-4000-8000-000000000002";
    const result = await orphanExportObjects(
      [`${user}/${menu}/a.pdf`, `${user}/${old}/b.pdf`, "unknown.pdf"],
      async () => new Set([menu])
    );
    expect(result.orphanPaths).toEqual([`${user}/${old}/b.pdf`]);
    expect(result.skippedUnmapped).toBe(1);
  });
  it("fails closed on menu lookup failure", async () => {
    await expect(
      orphanExportObjects([`${user}/${menu}/a.pdf`], async () => {
        throw new Error("unavailable");
      })
    ).rejects.toThrow("unavailable");
  });
  it("lists all pages before removing, including nested account files", async () => {
    const storage: ExportStorage = {
      list: vi.fn(async (prefix, options) => ({
        error: null,
        data:
          prefix === user
            ? [{ name: menu, id: null }]
            : options.offset === 0
              ? Array.from({ length: 100 }, (_, i) => ({ name: `${i}.pdf`, id: `file${i}` }))
              : [{ name: "last.pdf", id: "last" }],
      })),
      remove: vi.fn(async () => ({ error: null })),
    };
    const paths = await listExportObjects(storage, user);
    expect(paths).toHaveLength(101);
    expect(storage.remove).not.toHaveBeenCalled();
    expect(await removeExportObjects(storage, paths)).toBe(101);
    expect(storage.remove).toHaveBeenCalledTimes(2);
    expect(paths[100]).toBe(`${user}/${menu}/last.pdf`);
  });
  it("does not continue after storage failure", async () => {
    const storage: ExportStorage = {
      list: vi.fn(async () => ({ data: null, error: "failure" })),
      remove: vi.fn(async () => ({ error: "failure" })),
    };
    await expect(listExportObjects(storage)).rejects.toThrow("export_storage_list_failed");
    await expect(removeExportObjects(storage, ["a"])).rejects.toThrow(
      "export_storage_remove_failed"
    );
  });
  it("single-use cleanup code: valid once; replay, expiry, forged and missing codes fail closed", async () => {
    const valid = "c".repeat(64),
      expired = "e".repeat(64);
    const store = new Map([
      [valid, Date.now() + 300_000],
      [expired, Date.now() - 1],
    ]);
    const consume = vi.fn(async (code: string) => {
      const expiry = store.get(code);
      store.delete(code);
      return expiry !== undefined && expiry > Date.now();
    });
    const auth = "Bearer anon-jwt";
    expect(await cleanupCodeAuthorized({ auth, code: valid, consume })).toBe(true);
    expect(await cleanupCodeAuthorized({ auth, code: valid, consume })).toBe(false);
    expect(await cleanupCodeAuthorized({ auth, code: expired, consume })).toBe(false);
    expect(await cleanupCodeAuthorized({ auth, code: "f".repeat(64), consume })).toBe(false);
    const calls = consume.mock.calls.length;
    for (const code of [null, "", "short", "C".repeat(64), "g".repeat(64)])
      expect(await cleanupCodeAuthorized({ auth, code, consume })).toBe(false);
    expect(await cleanupCodeAuthorized({ auth: null, code: "d".repeat(64), consume })).toBe(false);
    expect(consume.mock.calls.length).toBe(calls);
    const failing = async () => {
      throw new Error("rpc_unavailable");
    };
    expect(await cleanupCodeAuthorized({ auth, code: "d".repeat(64), consume: failing })).toBe(
      false
    );
  });
});

describe("deleted/non-deleted access matrix", () => {
  for (const persona of [
    "free owner",
    "subscriber",
    "paid owner",
    "shared viewer",
    "anonymous",
  ] as const)
    for (const status of ["saved", "deleted"] as const)
      it(`${persona} / ${status}`, async () => {
        const repo: AccessRepository = {
          menu: vi.fn(async () => ({ id: menu, ownerId: user, status, isShared: true })),
          settings: vi.fn(
            async () =>
              new Map([
                [
                  "offers.subscription.enabled",
                  { key: "offers.subscription.enabled", value: true, version: 1 },
                ],
                [
                  "offers.menu_pass.enabled",
                  { key: "offers.menu_pass.enabled", value: true, version: 1 },
                ],
              ])
          ),
          purchase: vi.fn(async () =>
            persona === "paid owner"
              ? { userId: user, menuId: menu, status: "paid" as const }
              : null
          ),
          subscription: vi.fn(async () =>
            persona === "subscriber"
              ? { tier: "home_chef" as const, status: "active" as const, currentPeriodEnd: null }
              : null
          ),
        };
        const viewer =
          persona === "anonymous" ? null : persona === "shared viewer" ? "other" : user;
        const access = await createAccessResolver(repo)(viewer, menu);
        expect(access.overview).toBe(status === "saved");
        expect(access.recipe).toBe(
          status === "deleted"
            ? "none"
            : persona === "paid owner" || persona === "subscriber"
              ? "full"
              : persona === "free owner"
                ? "teaser"
                : "none"
        );
        expect(access.pdf).toBe(
          status === "saved" && (persona === "paid owner" || persona === "subscriber")
            ? "clean"
            : "none"
        );
        expect(access.pdfQuota).toBe(
          status === "deleted"
            ? "none"
            : persona === "paid owner"
              ? "unlimited"
              : persona === "subscriber"
                ? "tier"
                : "none"
        );
        if (status === "deleted") {
          expect(repo.purchase).not.toHaveBeenCalled();
          expect(repo.settings).not.toHaveBeenCalled();
        }
      });
});
