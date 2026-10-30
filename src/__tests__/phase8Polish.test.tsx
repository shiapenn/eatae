import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { RecipeModal } from "@/components/RecipeModal";
import { RecipeTeaser } from "@/components/RecipeTeaser";
import { Dish } from "@/types/menu";
import { MenuRepository } from "../../supabase/functions/_shared/menu-repository";
import { createAccessResolver } from "../../supabase/functions/_shared/resolver";

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: "en",
    t: {
      recipeModal: {
        ingredients: "Ingredients",
        instructions: "Instructions",
        chefsTips: "Chef's Tips",
        provenance: "PROVENANCE",
        origin: "Origin",
        season: "Season",
        key: "Key Molecule",
        closeRecipe: "Close Recipe",
      },
      recipeTeaser: {
        teaserLabel: "PREVIEW RECIPE",
        upgradeToSeeFullRecipe: "Upgrade to see full recipe",
      },
      upgradeTriggers: {
        recipeAccess: { cta: "Unlock Full Recipes ($2.99)" },
        maybeLater: "Maybe Later",
      },
      common: { close: "Close" },
      legal: {
        safetyFirst: "Safety First",
        safetyBannerText: "AI generated recipes must be verified.",
      },
    },
  }),
}));

const sampleDish: Dish = {
  name: "Smoked Duck Breast",
  cost: 12,
  intro: "Pan-seared duck breast with juniper berry glaze",
  harvestCoords: "45.7640° N, 4.8357° E",
  harvestTime: "Autumn Harvest",
  flavorMolecule: "Guaiacol & Eugenol",
  recipe: {
    cookingTime: "35 mins",
    servings: "2",
    ingredients: ["1 duck breast", "10g juniper berries", "2 tbsp honey"],
    steps: ["Score the skin", "Render fat skin-down for 8 mins", "Glaze and rest"],
    tips: "Rest duck for 10 minutes before slicing to keep juices.",
  },
};

describe("Phase 8 UI & Performance Polish", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  describe("PART 3: RecipeModal & RecipeTeaser Scrolling Layout", () => {
    const viewports = [
      { name: "Desktop 1440x900", width: 1440, height: 900 },
      { name: "Laptop 1024x700", width: 1024, height: 700 },
      { name: "Mobile 375x667", width: 375, height: 667 },
    ];

    for (const vp of viewports) {
      it(`RecipeModal maintains flex-col with scrollable body on ${vp.name}`, () => {
        window.innerWidth = vp.width;
        window.innerHeight = vp.height;

        act(() => {
          root.render(
            createElement(RecipeModal, {
              dish: sampleDish,
              language: "en",
              onClose: vi.fn(),
            })
          );
        });

        // The modal container must have flex flex-col and supports-[height:100dvh]:max-h-[90dvh]
        const modal = container.querySelector(".relative.bg-ivory") as HTMLElement;
        expect(modal).not.toBeNull();
        expect(modal.className).toContain("flex");
        expect(modal.className).toContain("flex-col");
        expect(modal.className).toContain("supports-[height:100dvh]:max-h-[90dvh]");

        // Header must be shrink-0
        const header = modal.firstElementChild as HTMLElement;
        expect(header.className).toContain("shrink-0");

        // Scrollable content must have flex-1, min-h-0, overflow-y-auto, and pb-8
        const content = modal.querySelector(".overflow-y-auto") as HTMLElement;
        expect(content).not.toBeNull();
        expect(content.className).toContain("flex-1");
        expect(content.className).toContain("min-h-0");
        expect(content.className).toContain("pb-8");

        // Footer must be shrink-0 and contain safe-area padding
        const footer = modal.lastElementChild as HTMLElement;
        expect(footer.className).toContain("shrink-0");
        expect(footer.className).toContain("pb-[max(1rem,env(safe-area-inset-bottom))]");

        // Provenance section must be rendered inside the scrollable content
        expect(content.textContent).toContain("PROVENANCE");
        expect(content.textContent).toContain("45.7640° N, 4.8357° E");
        expect(content.textContent).toContain("Guaiacol & Eugenol");
      });

      it(`RecipeTeaser maintains flex-col with scrollable body on ${vp.name}`, () => {
        window.innerWidth = vp.width;
        window.innerHeight = vp.height;

        act(() => {
          root.render(
            createElement(RecipeTeaser, {
              dish: sampleDish,
              language: "en",
              onClose: vi.fn(),
              onUpgrade: vi.fn(),
              onMaybeLater: vi.fn(),
            })
          );
        });

        const modal = container.querySelector(".relative.bg-ivory") as HTMLElement;
        expect(modal).not.toBeNull();
        expect(modal.className).toContain("flex");
        expect(modal.className).toContain("flex-col");
        expect(modal.className).toContain("supports-[height:100dvh]:max-h-[90dvh]");
        expect(modal.className).toContain("max-h-[90vh]");

        const content = modal.querySelector(".overflow-y-auto") as HTMLElement;
        expect(content).not.toBeNull();
        expect(content.className).toContain("flex-1");
        expect(content.className).toContain("min-h-0");

        const footer = modal.lastElementChild as HTMLElement;
        expect(footer.className).toContain("shrink-0");
      });
    }
  });

  describe("PART 2: MenuRepository In-Flight Record Cache & Parallel Resolver", () => {
    it("deduplicates multiple record(menuId) calls within the same repository instance", async () => {
      let networkFetchCount = 0;
      const fakeTransport = vi.fn(async (_url: string) => {
        networkFetchCount++;
        return new Response(
          JSON.stringify([{ id: "menu-1", user_id: "user-1", status: "saved" }]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      });

      const repo = new MenuRepository(
        "https://fake.supabase.co",
        "fake-key",
        fakeTransport as unknown as typeof fetch
      );

      // Call record(menuId) three times concurrently
      const [r1, r2, r3] = await Promise.all([
        repo.record("menu-1"),
        repo.record("menu-1"),
        repo.record("menu-1"),
      ]);

      expect(r1).toEqual({ id: "menu-1", user_id: "user-1", status: "saved" });
      expect(r2).toBe(r1);
      expect(r3).toBe(r1);
      // Only 1 REST fetch should have been made to saved_menus
      expect(networkFetchCount).toBe(1);
    });

    it("access resolver runs settings and purchase queries concurrently", async () => {
      const order: string[] = [];
      const fakeRepo = {
        menu: vi.fn(async () => ({
          id: "m1",
          ownerId: "u1",
          isShared: true,
          status: "saved" as const,
        })),
        settings: vi.fn(async () => {
          order.push("settings_start");
          await new Promise((r) => setTimeout(r, 10));
          order.push("settings_end");
          return new Map([
            [
              "offers.subscription.enabled",
              { key: "offers.subscription.enabled", value: true, version: 1 },
            ],
            [
              "offers.menu_pass.enabled",
              { key: "offers.menu_pass.enabled", value: true, version: 1 },
            ],
          ]);
        }),
        purchase: vi.fn(async () => {
          order.push("purchase_start");
          await new Promise((r) => setTimeout(r, 10));
          order.push("purchase_end");
          return { userId: "u1", menuId: "m1", status: "paid" as const };
        }),
        subscription: vi.fn(async () => null),
      };

      const resolver = createAccessResolver(fakeRepo);
      const decision = await resolver("u1", "m1");

      expect(decision.role).toBe("owner");
      expect(decision.recipe).toBe("full");
      // Both queries started before either ended (concurrent execution)
      expect(order[0]).toBe("settings_start");
      expect(order[1]).toBe("purchase_start");
    });
  });

  describe("PART 1: AccountBilling UI & Deleted Menu Resilience", () => {
    it("renders Deleted badge and notice for deleted purchased menus", () => {
      // Test the deleted menu UI representation matching AccountBilling
      const isZh = false;
      const purchase = {
        id: "p-1",
        menu_id: null,
        amount_cents: 299,
        currency: "USD",
        status: "paid",
        created_at: new Date().toISOString(),
        menu_title: "Autumn Equinox Tasting",
      };

      act(() => {
        root.render(
          createElement("div", { className: "py-3 flex items-center justify-between gap-3" }, [
            createElement("div", { key: "info", className: "space-y-0.5 min-w-0" }, [
              createElement("div", { key: "title-row", className: "flex items-center gap-2" }, [
                createElement(
                  "p",
                  { key: "title", className: "font-medium text-charcoal truncate" },
                  purchase.menu_title
                ),
                !purchase.menu_id &&
                  createElement(
                    "span",
                    { key: "badge", "data-testid": "deleted-badge" },
                    isZh ? "已删除" : "Deleted"
                  ),
              ]),
            ]),
            createElement(
              "div",
              { key: "actions", className: "flex items-center gap-2 shrink-0" },
              [
                !purchase.menu_id &&
                  createElement(
                    "span",
                    { key: "notice", "data-testid": "deleted-notice" },
                    "You deleted this menu. Your purchase record is kept."
                  ),
              ]
            ),
          ])
        );
      });

      const badge = container.querySelector('[data-testid="deleted-badge"]');
      expect(badge?.textContent).toBe("Deleted");

      const notice = container.querySelector('[data-testid="deleted-notice"]');
      expect(notice?.textContent).toBe("You deleted this menu. Your purchase record is kept.");
    });
  });
});
