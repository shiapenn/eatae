/** ## Modification Guide: assert real server projections and repository transport, never styling or snapshots. */
import { describe, expect, it, vi } from "vitest";
import { overviewOnly, splitGeneratedMenu, buildTeaser, sharedOverview } from "../../supabase/functions/_shared/menu-contract";
import { MenuRepository } from "../../supabase/functions/_shared/menu-repository";
import { verifyDeployedDefinitions, repositoryDefinitions } from "../../scripts/monetization/deployedDefinitions";
const recipe = { ingredients: ["first", "second", "SECRET_INGREDIENT"], steps: ["first step", "SECRET_STEP"], tips: "SECRET_TIP", cookingTime: "30m", servings: "4", hidden: "SECRET_EXTRA" };
const menu = { carteBlanche: { phrase: "Test", recipe }, manifesto: ["Overview"], dishes: [{ name: "Dish", cost: 5, intro: "Overview", recipe, hidden: recipe }], totalCost: 5, unexpected: recipe };
describe("protected content projection", () => {
  it("generation overview drops nested recipes and all unknown fields", () => {
    expect(JSON.stringify(overviewOnly(menu))).not.toContain("SECRET");
    expect(overviewOnly(menu).dishes[0]).not.toHaveProperty("recipe");
    expect(splitGeneratedMenu(menu).recipes[0].recipe.steps[1]).toBe("SECRET_STEP");
  });
  it("teaser sends exactly configured first N ingredients/M steps and no metadata or tips", () => {
    expect(buildTeaser(recipe, 2, 1)).toEqual({ ingredients: ["first", "second"], steps: ["first step"] });
    expect(JSON.stringify(buildTeaser(recipe, 2, 1))).not.toContain("SECRET");
  });
  it("shared overview never includes input data, budget, owner ID or recipes", () => {
    const projected = sharedOverview({ id: "id", menu_data: menu, user_id: "owner", budget: 200, input_data: { language: "en", secret: "PRIVATE" } });
    expect(projected).not.toHaveProperty("input_data");
    expect(projected).not.toHaveProperty("user_id");
    expect(projected).not.toHaveProperty("budget");
    expect(JSON.stringify(projected)).not.toContain("SECRET");
    expect(JSON.stringify(projected)).not.toContain("PRIVATE");
  });
  it("server repository fails unavailable on transport errors rather than false entitlement", async () => {
    const transport = vi.fn().mockResolvedValue(new Response("denied", { status: 403 }));
    const repository = new MenuRepository("https://example.invalid", "test-only", transport);
    await expect(repository.purchase("owner", "menu")).rejects.toThrow("Repository unavailable (403)");
  });
});
describe("deployed definition comparator", () => {
  it("requires all four latest RPC definitions including the admin guard", () => {
    const expected = repositoryDefinitions();
    expect(verifyDeployedDefinitions(expected)).toHaveLength(4);
    const changed = expected.map((row) => ({ ...row, definition: row.definition.replace("IF NOT public.has_role('admin')", "IF false") }));
    expect(() => verifyDeployedDefinitions(changed)).toThrow("Deployed RPC drift");
    expect(() => verifyDeployedDefinitions(expected.slice(1))).toThrow("Deployed RPC drift");
  });
});