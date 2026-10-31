/** ## Modification Guide: exercise production cleanup with isolated fake Storage, never hosted writes. */
import { describe, expect, it, vi } from "vitest";
import {
  exportRetentionDays,
  runExportCleanup,
} from "../../supabase/functions/_shared/export-retention";
import type {
  ExportStorage,
  StorageEntry,
} from "../../supabase/functions/_shared/menu-export-cleanup";
const owner = "a9000000-0000-4000-8000-000000000001";
const menu = "b9000000-0000-4000-8000-000000000001";
const orphan = "b9000000-0000-4000-8000-000000000002";
const now = Date.parse("2026-10-31T03:50:00Z");
const age = (hours: number) => new Date(now - hours * 3600000).toISOString();
const settings = new Map([
  ["exports.retention_days", { key: "exports.retention_days", value: 14, version: 1 }],
]);
function storage(files: StorageEntry[]): ExportStorage {
  return {
    list: vi.fn(async (prefix) => ({
      error: null,
      data: !prefix
        ? [{ name: owner }]
        : prefix === owner
          ? [{ name: menu }, { name: orphan }]
          : prefix.endsWith(menu)
            ? files
            : [{ name: "orphan.pdf", id: "orphan", created_at: age(1) }],
    })),
    remove: vi.fn(async () => ({ error: null })),
  };
}
const deps = (s: ExportStorage) => ({
  storage: s,
  settings,
  existingMenus: async () => new Set([menu]),
  now: () => now,
});
describe("age-based export cleanup", () => {
  it("keeps 13 days 23 hours and removes 14 days 1 hour even for an existing menu", async () => {
    const s = storage([
      { name: "keep.pdf", id: "keep", created_at: age(335) },
      { name: "old.pdf", id: "old", created_at: age(337) },
    ]);
    const report = await runExportCleanup(deps(s));
    expect(report.wouldRemove.find((o) => o.path.endsWith("old.pdf"))?.reason).toBe("age");
    expect(report.wouldRemove.some((o) => o.path.endsWith("keep.pdf"))).toBe(false);
  });
  it("keeps exactly 14 days because only strictly older objects expire", async () => {
    const report = await runExportCleanup(
      deps(storage([{ name: "boundary.pdf", id: "boundary", created_at: age(336) }]))
    );
    expect(report.wouldRemove.some((o) => o.path.endsWith("boundary.pdf"))).toBe(false);
  });
  it("is dry-run by default and reports age and orphan reasons without deleting", async () => {
    const s = storage([{ name: "old.pdf", id: "old", created_at: age(337) }]);
    const report = await runExportCleanup(deps(s));
    expect(report.dryRun).toBe(true);
    expect(report.retentionDays).toBe(14);
    expect(report.removed).toBe(0);
    expect(report.wouldRemove.map((o) => o.reason)).toEqual(["orphan", "age"]);
    expect(s.remove).not.toHaveBeenCalled();
  });
  it("a failure deleting one object does not stop the remaining objects", async () => {
    const s = storage([
      { name: "old.pdf", id: "old", created_at: age(337) },
      { name: "older.pdf", id: "older", created_at: age(400) },
    ]);
    s.remove = vi
      .fn()
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValueOnce({ error: "denied" })
      .mockResolvedValue({ error: null });
    const report = await runExportCleanup(deps(s), false);
    expect(s.remove).toHaveBeenCalledTimes(3);
    expect(report.failed).toBe(2);
    expect(report.removed).toBe(1);
    expect(report.failedPaths).toHaveLength(2);
  });
  it("preserves existing files with missing/invalid created_at instead of using updated_at", async () => {
    const report = await runExportCleanup(
      deps(
        storage([
          { name: "missing.pdf", id: "missing" },
          {
            name: "invalid.pdf",
            id: "invalid",
            created_at: "bad",
            metadata: { updated_at: age(500) },
          },
        ])
      )
    );
    expect(report.skippedInvalidAge).toBe(2);
    expect(report.candidates).toBe(1);
  });
  it("protects unknown paths even if very old", async () => {
    const s: ExportStorage = {
      list: vi.fn(async () => ({
        data: [{ name: "unknown.pdf", id: "unknown", created_at: age(500) }],
        error: null,
      })),
      remove: vi.fn(),
    };
    const report = await runExportCleanup(deps(s), false);
    expect(report.skippedUnmapped).toBe(1);
    expect(report.candidates).toBe(0);
    expect(s.remove).not.toHaveBeenCalled();
  });
  it("fails closed on lookup failure before deletion", async () => {
    const s = storage([{ name: "old.pdf", id: "old", created_at: age(337) }]);
    await expect(
      runExportCleanup(
        {
          ...deps(s),
          existingMenus: async () => {
            throw new Error("lookup");
          },
        },
        false
      )
    ).rejects.toThrow("lookup");
    expect(s.remove).not.toHaveBeenCalled();
  });
  it("reads the configured retention rather than hardcoding fourteen days", async () => {
    const s = storage([{ name: "old.pdf", id: "old", created_at: age(337) }]);
    const report = await runExportCleanup({
      ...deps(s),
      settings: new Map([
        ["exports.retention_days", { key: "exports.retention_days", value: 30, version: 2 }],
      ]),
    });
    expect(report.retentionDays).toBe(30);
    expect(report.candidates).toBe(1);
  });
  for (const value of [undefined, 0, 91, "14", 1.5])
    it(`rejects unavailable/invalid retention ${value}`, () => {
      expect(() =>
        exportRetentionDays(
          new Map([
            ["exports.retention_days", { key: "exports.retention_days", value, version: 1 }],
          ])
        )
      ).toThrow();
    });
});
