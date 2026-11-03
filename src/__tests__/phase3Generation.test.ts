// @vitest-environment jsdom
/** ## Modification Guide: test request authority and exactly-once effects, not presentation. */
import { describe, it, expect, vi } from "vitest";
import {
  runGeneration,
  canonicalInput,
  type GenerationStore,
} from "../../supabase/functions/_shared/generation-service";
import {
  writePendingGeneration,
  clearPendingGeneration,
  readPendingGeneration,
} from "../lib/pendingGeneration";
import type { MenuInput } from "../types/menu";
const requestId = "a1111111-1111-4111-8111-111111111111";
function fixture() {
  let status = "new";
  let menuCount = 0;
  let quota = 0;
  const store: GenerationStore = {
    begin: vi.fn(async () => {
      if (status !== "new") return { state: status, menuId: "menu" };
      status = "pending";
      quota++;
      return { state: "started" };
    }),
    finish: vi.fn(async () => {
      status = "succeeded";
      menuCount++;
      return { id: "menu" };
    }),
    fail: vi.fn(async () => {
      status = "failed";
    }),
    record: vi.fn(async () => ({
      id: "menu",
      user_id: "owner",
      status: "saved",
      menu_data: { dishes: [] },
    })),
  };
  const generate = vi.fn(async () => ({
    overview: { dishes: [] },
    recipes: [{ private: "recipe" }],
  }));
  const args = {
    userId: "owner",
    requestId,
    input: {},
    inputHash: "h".repeat(64),
    provenance: {},
    store,
    generate,
  };
  return { args, store, counts: () => ({ menus: menuCount, quota }) };
}
describe("Phase 3 generation authority", () => {
  for (const flow of ["double submit", "second tab", "double OAuth return"])
    it(`${flow} creates one menu and consumes one quota unit`, async () => {
      const f = fixture();
      const replies = await Promise.all([runGeneration(f.args), runGeneration(f.args)]);
      expect(replies.map((r) => r.status).sort()).toEqual([200, 202]);
      expect((await runGeneration(f.args)).body.menuId).toBe("menu");
      expect(f.counts()).toEqual({ menus: 1, quota: 1 });
      expect(f.args.generate).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(replies)).not.toContain("private");
    });
  it("rejects guest generation before any database, AI or quota work", async () => {
    const f = fixture();
    expect((await runGeneration({ ...f.args, userId: null })).status).toBe(401);
    expect(f.store.begin).not.toHaveBeenCalled();
    expect(f.counts()).toEqual({ menus: 0, quota: 0 });
  });
  it("does not allow reusing an ID with different input", async () => {
    const f = fixture();
    f.store.begin = vi.fn(async () => ({ state: "conflict" }));
    expect((await runGeneration(f.args)).status).toBe(409);
    expect(f.args.generate).not.toHaveBeenCalled();
  });
  it("failed and pending requests never restart or consume quota again", async () => {
    const f = fixture();
    f.args.generate = vi.fn(async () => {
      throw new Error("timeout");
    });
    await expect(runGeneration(f.args)).rejects.toThrow("timeout");
    expect((await runGeneration(f.args)).status).toBe(503);
    expect(f.counts()).toEqual({ menus: 0, quota: 1 });
  });
  it("canonical input is key-order independent", () => {
    expect(canonicalInput({ b: { z: 2, a: 1 }, a: [] })).toBe(
      canonicalInput({ a: [], b: { a: 1, z: 2 } })
    );
  });
  it("a login in another tab keeps the form and the same request ID until success", () => {
    localStorage.clear();
    const input = {
      location: "Shanghai",
      date: "2026-11-01",
      persons: 3,
      budget: 100,
      currency: "CNY",
      language: "cn",
      devices: [],
      specialIngredient: "",
    } as MenuInput;
    const pending = writePendingGeneration(input);
    expect(readPendingGeneration()).toEqual(pending);
    expect(writePendingGeneration(input).requestId).toBe(pending.requestId);
    clearPendingGeneration("different");
    expect(readPendingGeneration()?.requestId).toBe(pending.requestId);
    clearPendingGeneration(pending.requestId);
    expect(readPendingGeneration()).toBeNull();
  });
});
