/** ## Modification Guide: test real shared adapters and source-derived seeds, not UI copy or markup. */
import { describe, it, expect, vi } from "vitest";
import { buildSeeds } from "../../scripts/monetization/sourceSeeds";
import seeds from "@/data/monetization/phase1-seeds.json";
import { COOKING_METHOD_ITEMS } from "@/data/cooking-methods/items";
import { PREFERENCE_ITEMS } from "@/data/preferences/items";
import { USAGE_LIMITS } from "@/config/usageLimits";
import { PREMIUM_DEVICES as MENU_PREMIUM } from "@/types/menu";
import { PREMIUM_DEVICES as TRIGGER_PREMIUM } from "@/config/upgradeTriggerMessages";
import {
  createSettingsReader,
  requiredSetting,
  SettingsUnavailableError,
} from "../../supabase/functions/_shared/settings";
import { emitServerEvent } from "../../supabase/functions/_shared/events";
import baseline from "../../scripts/pdf-benchmark/before-baseline.json";
import { overviewCell } from "@/lib/monetization/overview";
import { checkSeedParity } from "../../scripts/monetization/checkSeeds";

describe("source-derived foundations", () => {
  it("premium source lists agree and option IDs are unique", () => {
    const premium = seeds.options
      .filter((row) => row.tier_required === "subscription")
      .map((row) => row.option_id)
      .sort();
    expect(premium).toEqual([...MENU_PREMIUM].sort());
    expect(premium).toEqual([...TRIGGER_PREMIUM].sort());
    expect(new Set(seeds.options.map((row) => row.option_id)).size).toBe(seeds.options.length);
  });
  it("checked-in seeds match source extraction", () => expect(buildSeeds()).toEqual(seeds));
  it("CI parity gate fails on a changed seeded quota without rewriting the snapshot", () => {
    const drift = structuredClone(seeds);
    const quota = drift.settings.find((row) => row.key === "limits.free.weekly_menus");
    if (!quota || typeof quota.value !== "number") throw new Error("Missing seeded quota");
    quota.value += 1;
    expect(() => checkSeedParity(drift)).toThrow("Monetization seed drift");
    expect(() => checkSeedParity(seeds)).not.toThrow();
  });
  it("catalog IDs exactly match both canonical item registries", () =>
    expect(seeds.options.map((row) => row.option_id).sort()).toEqual(
      [...COOKING_METHOD_ITEMS, ...PREFERENCE_ITEMS].map((row) => row.id).sort()
    ));
  it("Phase 1 preserves current weekly limits before activation", () => {
    const values = new Map(seeds.settings.map((row) => [row.key, row.value]));
    for (const [tier, limits] of Object.entries(USAGE_LIMITS)) {
      expect(values.get(`limits.${tier}.weekly_menus`)).toBe(limits.weeklyMenuLimit);
      expect(values.get(`limits.${tier}.weekly_pdfs`)).toBe(limits.weeklyPdfLimit);
    }
  });
  it("clone daily cap defaults to 20", () =>
    expect(seeds.settings.find((row) => row.key === "share.clone_daily_cap")?.value).toBe(20));
  it("Phase 2 free PDF allowance is zero", () =>
    expect(seeds.settings.find((row) => row.key === "limits.free.weekly_pdfs")?.value).toBe(0));
  it("event retention defaults to 24 months", () =>
    expect(seeds.settings.find((row) => row.key === "events.retention_months")?.value).toBe(24));
  it("preserves 12-dish recipe pack at 16 pages as before baseline", () =>
    expect(baseline.recipePacks.find((row) => row.dishes === 12)?.pages).toBe(16));
});
describe("planned access map", () => {
  it("Menu Pass exports use no weekly quota", () => {
    const cell = overviewCell("menu_pass", "export", false);
    expect(cell.action).toBe("noQuota");
    expect(cell.keys.some((key) => key.endsWith("weekly_pdfs"))).toBe(false);
  });
  it("disabled subscriptions resolve to free access in the launch map", () => {
    expect(overviewCell("home_chef", "menu", false).action).toBe("teaser");
    expect(overviewCell("home_chef", "generate", false).keys).toEqual(["limits.free.weekly_menus"]);
  });
  it("guests and non-owners cannot export someone else's recipes", () => {
    expect(overviewCell("guest", "export", true).action).toBe("blocked");
    expect(overviewCell("shared_viewer", "export", true).action).toBe("blocked");
  });
});
describe("shared settings reader", () => {
  it("caches for 45 seconds and fresh reads bypass cache", async () => {
    let now = 0;
    const load = vi
      .fn()
      .mockResolvedValue([{ key: "limits.free.weekly_menus", value: 5, version: 1 }]);
    const read = createSettingsReader(load, () => now);
    await read();
    now = 44999;
    await read();
    expect(load).toHaveBeenCalledTimes(1);
    now = 45000;
    await read();
    expect(load).toHaveBeenCalledTimes(2);
    await read(true);
    expect(load).toHaveBeenCalledTimes(3);
  });
  it("fails closed after expiry and does not reuse stale cached values", async () => {
    let now = 0;
    const load = vi
      .fn()
      .mockResolvedValueOnce([{ key: "test", value: 5, version: 1 }])
      .mockRejectedValue(new Error("offline"));
    const read = createSettingsReader(load, () => now);
    await read();
    now = 45000;
    await expect(read()).rejects.toBeInstanceOf(SettingsUnavailableError);
    await expect(read()).rejects.toBeInstanceOf(SettingsUnavailableError);
  });
  it("rejects empty or malformed data without default values", async () => {
    await expect(createSettingsReader(async () => [])()).rejects.toBeInstanceOf(
      SettingsUnavailableError
    );
    expect(() =>
      requiredSetting(new Map(), "missing", (value): value is number => typeof value === "number")
    ).toThrow(SettingsUnavailableError);
  });
});
describe("server event emitter", () => {
  it("persists only through the service-only emitter RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: "event-id", error: null });
    await emitServerEvent(
      { rpc },
      {
        type: "menu_generated",
        userId: null,
        menuId: null,
        props: { dish_count: 12 },
        appVersion: "phase1",
      }
    );
    expect(rpc).toHaveBeenCalledWith("emit_menu_event", {
      p_event_type: "menu_generated",
      p_user_id: null,
      p_menu_id: null,
      p_props: { dish_count: 12 },
      p_app_version: "phase1",
    });
  });
  it("rejects recipe content before persistence", async () => {
    const rpc = vi.fn();
    await expect(
      emitServerEvent(
        { rpc },
        {
          type: "menu_generated",
          userId: null,
          menuId: null,
          props: { recipe: "private" },
          appVersion: "phase1",
        }
      )
    ).rejects.toThrow("not allowlisted");
    expect(rpc).not.toHaveBeenCalled();
  });
});
