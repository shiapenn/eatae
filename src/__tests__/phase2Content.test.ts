/** ## Modification Guide: assert real server projections and repository transport, never styling or snapshots. */
import { describe, expect, it, vi } from "vitest";
import {
  overviewOnly,
  splitGeneratedMenu,
  buildTeaser,
  sharedOverview,
} from "../../supabase/functions/_shared/menu-contract";
import { MenuRepository } from "../../supabase/functions/_shared/menu-repository";
import {
  verifyDeployedDefinitions,
  repositoryDefinitions,
} from "../../scripts/monetization/deployedDefinitions";
import { effectiveTier, enforceOptionPolicy } from "../../supabase/functions/_shared/option-policy";
import { menuContent } from "../../supabase/functions/_shared/menu-content-service";
const recipe = {
  ingredients: ["first", "second", "SECRET_INGREDIENT"],
  steps: ["first step", "SECRET_STEP"],
  tips: "SECRET_TIP",
  cookingTime: "30m",
  servings: "4",
  hidden: "SECRET_EXTRA",
};
const menu = {
  carteBlanche: { phrase: "Test", recipe },
  manifesto: ["Overview"],
  dishes: [{ name: "Dish", cost: 5, intro: "Overview", recipe, hidden: recipe }],
  totalCost: 5,
  unexpected: recipe,
};
describe("protected content projection", () => {
  it("generation overview drops nested recipes and all unknown fields", () => {
    expect(JSON.stringify(overviewOnly(menu))).not.toContain("SECRET");
    expect(overviewOnly(menu).dishes[0]).not.toHaveProperty("recipe");
    expect(splitGeneratedMenu(menu).recipes[0].recipe.steps[1]).toBe("SECRET_STEP");
  });
  it("teaser sends exactly configured first N ingredients/M steps and no metadata or tips", () => {
    expect(buildTeaser(recipe, 2, 1)).toEqual({
      ingredients: ["first", "second"],
      steps: ["first step"],
    });
    expect(JSON.stringify(buildTeaser(recipe, 2, 1))).not.toContain("SECRET");
  });
  it("shared overview never includes input data, budget, owner ID or recipes", () => {
    const projected = sharedOverview({
      id: "id",
      menu_data: menu,
      user_id: "owner",
      budget: 200,
      input_data: { language: "en", secret: "PRIVATE" },
    });
    expect(projected).not.toHaveProperty("input_data");
    expect(projected).not.toHaveProperty("user_id");
    expect(projected).not.toHaveProperty("budget");
    expect(JSON.stringify(projected)).not.toContain("SECRET");
    expect(JSON.stringify(projected)).not.toContain("PRIVATE");
  });
  it("server repository fails unavailable on transport errors rather than false entitlement", async () => {
    const transport = vi.fn().mockResolvedValue(new Response("denied", { status: 403 }));
    const repository = new MenuRepository("https://example.invalid", "test-only", transport);
    await expect(repository.purchase("owner", "menu")).rejects.toThrow(
      "Repository unavailable (403)"
    );
  });
});
describe("deployed definition comparator", () => {
  it("requires all four latest RPC definitions including the admin guard", () => {
    const expected = repositoryDefinitions();
    expect(verifyDeployedDefinitions(expected)).toHaveLength(4);
    const changed = expected.map((row) => ({
      ...row,
      definition: row.definition.replace("IF NOT public.has_role('admin')", "IF false"),
    }));
    expect(() => verifyDeployedDefinitions(changed)).toThrow("Deployed RPC drift");
    expect(() => verifyDeployedDefinitions(expected.slice(1))).toThrow("Deployed RPC drift");
  });
});
describe("current server option policy", () => {
  const policy = { premiumIds: ["sous-vide"], retiredIds: ["retired"], freeMaxPrefs: 3 };
  it("rejects premium legacy and canonical methods for free users", () => {
    expect(enforceOptionPolicy({ devices: ["sous-vide"] }, policy, "free")).toBe(
      "premium_option_restricted"
    );
    expect(enforceOptionPolicy({ cookingMethods: ["sous-vide"] }, policy, "free")).toBe(
      "premium_option_restricted"
    );
  });
  it("free users have at most three distinct preferences across aliases", () => {
    expect(
      enforceOptionPolicy(
        { preferencesByCategory: { taste: ["a", "b", "c"] }, allergens: ["a"] },
        policy,
        "free"
      )
    ).toBeNull();
    expect(
      enforceOptionPolicy(
        { preferencesByCategory: { taste: ["a", "b", "c", "d"] } },
        policy,
        "free"
      )
    ).toBe("premium_option_restricted");
  });
  it("current subscribers can use premium methods but retired methods stay unavailable", () => {
    expect(enforceOptionPolicy({ devices: ["sous-vide"] }, policy, "home_chef")).toBeNull();
    expect(enforceOptionPolicy({ devices: ["retired"] }, policy, "pro_host")).toBe(
      "option_unavailable"
    );
  });
  it("subscription-off and past-due grant no premium option benefits", () => {
    const settings = new Map([
      [
        "offers.subscription.enabled",
        { key: "offers.subscription.enabled", value: false, version: 1 },
      ],
    ]);
    expect(
      effectiveTier(settings, { tier: "pro_host", status: "active", currentPeriodEnd: null })
    ).toBe("free");
    const toggle = settings.get("offers.subscription.enabled");
    if (!toggle) throw new Error("Missing offer toggle");
    toggle.value = true;
    expect(
      effectiveTier(settings, { tier: "pro_host", status: "past_due", currentPeriodEnd: null })
    ).toBe("free");
  });
});
describe("resolver-backed content endpoint", () => {
  function repo() {
    const repository = new MenuRepository("https://example.invalid", "test-only");
    repository.record = vi.fn(async () => ({
      id: "menu",
      user_id: "owner",
      is_shared: true,
      status: "saved",
      menu_data: menu,
      input_data: {},
    }));
    repository.settings = vi.fn(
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
          ["teaser.ingredient_count", { key: "teaser.ingredient_count", value: 2, version: 1 }],
          ["teaser.step_count", { key: "teaser.step_count", value: 1, version: 1 }],
        ])
    );
    repository.purchase = vi.fn(async () => null);
    repository.subscription = vi.fn(async () => null);
    repository.recipes = vi.fn(async () => [{ dish_index: 0, recipe }]);
    return repository;
  }
  it("free owner receives explicitly labeled teaser, not hidden recipe tails", async () => {
    const response = await menuContent(repo(), "owner", "menu");
    expect(response?.content.mode).toBe("teaser");
    expect(response?.content).toHaveProperty("is_teaser", true);
    expect(JSON.stringify(response)).not.toContain("SECRET");
  });
  it("paid owner receives full stored recipe", async () => {
    const repository = repo();
    repository.purchase = vi.fn(async () => ({
      userId: "owner",
      menuId: "menu",
      status: "paid" as const,
    }));
    const response = await menuContent(repository, "owner", "menu");
    expect(response?.content.mode).toBe("full");
    expect(JSON.stringify(response)).toContain("SECRET_STEP");
  });
  for (const viewer of [null, "other"])
    it(`${viewer ?? "anonymous"} shared viewer never loads recipes`, async () => {
      const repository = repo();
      const response = await menuContent(repository, viewer, "menu");
      expect(response?.content.mode).toBe("none");
      expect(repository.recipes).not.toHaveBeenCalled();
      expect(JSON.stringify(response)).not.toContain("SECRET");
    });
});
