/**
 * Launch-path matrix: every persona × every launch action, through the real server
 * service modules (resolver, menu-content, export authorization, generation) with an
 * in-memory repository standing in for the data layer. The database half of the same
 * matrix (quota, refunds, clone caps, missing rows) runs against a replayed local
 * database in scripts/db-tests/launch-path.sql.
 *
 * ## Modification Guide: assert decisions and data exposure only — never copy or styling.
 */
import { describe, expect, it, vi } from "vitest";
import { MenuRepository } from "../../supabase/functions/_shared/menu-repository";
import { menuContent } from "../../supabase/functions/_shared/menu-content-service";
import { authorizeMenuExport } from "../../supabase/functions/_shared/export-authorization";
import {
  runGeneration,
  type GenerationStore,
} from "../../supabase/functions/_shared/generation-service";
import { AccessUnavailableError } from "../../supabase/functions/_shared/resolver";
import { isAllowedOrigin } from "../../supabase/functions/_shared/cors";
import { classifyServiceFailure, shouldRetainGenerationRequest } from "../lib/serviceErrors";

type Persona = "new" | "free_used" | "weekly_limit" | "active_sub" | "canceled_sub" | "admin";
const PERSONAS: Persona[] = [
  "new",
  "free_used",
  "weekly_limit",
  "active_sub",
  "canceled_sub",
  "admin",
];
const MENU = "11111111-1111-4111-8111-111111111111";
const REQUEST = "22222222-2222-4222-8222-222222222222";
const RECIPE = {
  ingredients: ["a", "b", "c", "SECRET_INGREDIENT"],
  steps: ["s1", "SECRET_STEP"],
  tips: "SECRET_TIP",
};
const setting = (key: string, value: unknown) => [key, { key, value, version: 1 }] as const;

function repositoryFor(persona: Persona, opts: { shared?: boolean; failSettings?: boolean } = {}) {
  const repository = new MenuRepository("https://example.invalid", "test-only");
  repository.menu = vi.fn(async () => ({
    id: MENU,
    ownerId: persona,
    isShared: opts.shared ?? false,
    status: "saved" as const,
  }));
  repository.record = vi.fn(async () => ({
    id: MENU,
    user_id: persona,
    status: "saved",
    is_shared: opts.shared ?? false,
    budget: 120,
    input_data: { language: "en", private: "PRIVATE_INPUT" },
    menu_data: {
      carteBlanche: { phrase: "P" },
      manifesto: ["m"],
      dishes: [{ name: "d" }],
      totalCost: 5,
    },
  }));
  repository.recipes = vi.fn(async () => [{ dish_index: 0, recipe: RECIPE }]);
  repository.settings = vi.fn(async () => {
    if (opts.failSettings) throw new Error("settings transport down");
    return new Map([
      setting("offers.subscription.enabled", true),
      setting("offers.menu_pass.enabled", true),
      setting("teaser.ingredient_count", 3),
      setting("teaser.step_count", 1),
    ]);
  });
  repository.purchase = vi.fn(async () => null);
  // "new" models an account with no subscription row at all: must resolve to free.
  repository.subscription = vi.fn(async () =>
    persona === "new"
      ? null
      : persona === "active_sub"
        ? { tier: "home_chef" as const, status: "active" as const, currentPeriodEnd: null }
        : persona === "canceled_sub"
          ? { tier: "home_chef" as const, status: "canceled" as const, currentPeriodEnd: null }
          : { tier: "free" as const, status: "active" as const, currentPeriodEnd: null }
  );
  vi.spyOn(repository, "request").mockResolvedValue({ allowed: true, used: 1, quota: 10 });
  return repository;
}

function storeFor(persona: Persona): GenerationStore & { menus: number } {
  const store = {
    menus: 0,
    begin: vi.fn(async () =>
      persona === "weekly_limit"
        ? {
            state: "rejected",
            error: "quota_exceeded",
            statusCode: 429,
            quota: { used: 3, quota: 3 },
          }
        : { state: "started" }
    ),
    finish: vi.fn(async () => {
      store.menus++;
      return { id: MENU };
    }),
    fail: vi.fn(async () => undefined),
    record: vi.fn(async () => null),
  };
  return store;
}

const generate = (persona: Persona, store = storeFor(persona)) =>
  runGeneration({
    userId: persona,
    requestId: REQUEST,
    input: {},
    inputHash: "h".repeat(64),
    provenance: {},
    store,
    generate: async () => ({
      overview: { dishes: [{}] },
      recipes: [{ dish_index: 0, recipe: RECIPE }],
    }),
  });

describe.each(PERSONAS)("launch path: %s", (persona) => {
  const paid = persona === "active_sub";
  const limited = persona === "weekly_limit";

  it("generate: saved menu, or explicit weekly-limit (never unavailable)", async () => {
    const result = await generate(persona);
    if (limited) expect(result).toMatchObject({ status: 429, body: { error: "quota_exceeded" } });
    else expect(result).toMatchObject({ status: 200, body: { menuId: MENU } });
  });

  it("open own menu: overview plus teaser or full recipe, never not-found/unavailable", async () => {
    const content = await menuContent(repositoryFor(persona), persona, MENU);
    expect(content?.menu.is_owner).toBe(true);
    expect(content?.content.mode).toBe(paid ? "full" : "teaser");
    const text = JSON.stringify(content);
    if (paid) expect(text).toContain("SECRET_STEP");
    else expect(text).not.toContain("SECRET");
  });

  it("anonymous shared link: overview only, no recipe, no private input", async () => {
    const content = await menuContent(repositoryFor(persona, { shared: true }), null, MENU);
    expect(content?.content.mode).toBe("none");
    expect(JSON.stringify(content)).not.toMatch(/SECRET|PRIVATE_INPUT/);
    expect(content?.menu).not.toHaveProperty("input_data");
  });

  it("another signed-in user on the shared link: overview only", async () => {
    const content = await menuContent(
      repositoryFor(persona, { shared: true }),
      "someone-else",
      MENU
    );
    expect(content?.access.role).toBe("shared_viewer");
    expect(JSON.stringify(content)).not.toMatch(/SECRET|PRIVATE_INPUT/);
  });

  it("unshared menu is not found for anyone but the owner", async () => {
    expect(await menuContent(repositoryFor(persona), "someone-else", MENU)).toBeNull();
    expect(await menuContent(repositoryFor(persona), null, MENU)).toBeNull();
  });

  it("export: subscribers consume tier quota; free-tier owners are restricted (403, not 503)", async () => {
    const repository = repositoryFor(persona);
    const result = await authorizeMenuExport(repository, persona, MENU);
    expect(result.status).toBe(paid ? 200 : 403);
    if (!paid) expect(repository.request).not.toHaveBeenCalled();
  });

  it("a data-layer outage is 'unavailable', never not-found and never an access grant", async () => {
    await expect(
      menuContent(repositoryFor(persona, { failSettings: true }), persona, MENU)
    ).rejects.toBeInstanceOf(AccessUnavailableError);
  });
});

describe("generation failure keeps the request retryable and uncounted", () => {
  it("model failure calls fail (refund) and saves nothing", async () => {
    const store = storeFor("free_used");
    await expect(
      runGeneration({
        userId: "free_used",
        requestId: REQUEST,
        input: {},
        inputHash: "h".repeat(64),
        provenance: {},
        store,
        generate: async () => {
          throw new Error("model down");
        },
      })
    ).rejects.toThrow("model down");
    expect(store.fail).toHaveBeenCalledWith("free_used", REQUEST);
    expect(store.menus).toBe(0);
  });
  it("client keeps the same request ID for refunded/ambiguous failures only", () => {
    expect(shouldRetainGenerationRequest(503, "generation_failed")).toBe(true);
    expect(shouldRetainGenerationRequest(422, "MENU_SCHEMA_INVALID")).toBe(true);
    expect(shouldRetainGenerationRequest(null, "")).toBe(true);
    expect(shouldRetainGenerationRequest(429, "quota_exceeded")).toBe(false);
    expect(shouldRetainGenerationRequest(429, "rate_limit_exceeded")).toBe(false);
    expect(shouldRetainGenerationRequest(403, "premium_option_restricted")).toBe(false);
  });
});

describe("three distinct failure states", () => {
  it("not found, limit reached and unavailable are never confused", () => {
    expect(classifyServiceFailure(404, "not_found")).toBe("not_found");
    expect(classifyServiceFailure(429, "quota_exceeded")).toBe("limit_reached");
    expect(classifyServiceFailure(503, "content_unavailable")).toBe("unavailable");
    expect(classifyServiceFailure(null, "")).toBe("unavailable");
    expect(classifyServiceFailure(429, "rate_limit_exceeded")).toBe("rate_limited");
    expect(classifyServiceFailure(403, "menu_export_restricted")).toBe("restricted");
  });
});

describe("service origin allowlist", () => {
  it("accepts the live site, preview and in-editor project hosts", () => {
    for (const origin of [
      "https://eatae.xyz",
      "https://www.eatae.xyz",
      "https://ibuildeatae.lovable.app",
      "https://id-preview--4c6bf681-94bf-4916-bd15-f78823fee882.lovable.app",
      "https://4c6bf681-94bf-4916-bd15-f78823fee882.lovableproject.com",
      "https://4c6bf681-94bf-4916-bd15-f78823fee882-dev.lovableproject.com",
      "http://localhost:8080",
    ])
      expect(isAllowedOrigin(origin), origin).toBe(true);
  });
  it("rejects unrelated and look-alike hosts", () => {
    for (const origin of [
      "https://evil.example.com",
      "https://evil-lovableproject.com",
      "https://attacker.lovableproject.com",
      "https://4c6bf681-94bf-4916-bd15-f78823fee882.lovableproject.com.evil.net",
      "http://4c6bf681-94bf-4916-bd15-f78823fee882.lovableproject.com",
      "",
    ])
      expect(isAllowedOrigin(origin), origin).toBe(false);
  });
});
