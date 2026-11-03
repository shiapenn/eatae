// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import type { GeneratedMenu, Dish } from "@/types/menu";
import {
  createAccessResolver,
  type AccessRepository,
} from "../../supabase/functions/_shared/resolver";

// Mocks for useMenuOutputActions testing
const mockNavigate = vi.fn();
const mockInvoke = vi.fn();
const mockRpc = vi.fn();
let mockSubscriptionTier: "free" | "home_chef" | "pro_host" = "free";

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: "en",
    t: {
      messages: {
        somethingWentWrong: "Something went wrong.",
        failedToSaveMenu: "Failed to save menu.",
      },
    },
  }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscription: { tier: mockSubscriptionTier },
    tier: mockSubscriptionTier,
    usage: null,
  }),
}));

vi.mock("@/hooks/useStripeSubscription", () => ({
  useStripeSubscription: () => ({
    createCheckout: vi.fn(),
  }),
}));

vi.mock("@/hooks/useUpgradeTriggers", () => ({
  useUpgradeTriggers: () => ({
    triggerUpgrade: vi.fn(),
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: (...args: unknown[]) => mockInvoke(...args),
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

import { useMenuOutputActions } from "@/hooks/useMenuOutputActions";

const sampleDish: Dish = {
  name: "Pan-Seared Duck Breast",
  cost: 12,
  intro: "Crispy skin with blackberry reduction",
};

const sampleMenu: GeneratedMenu = {
  carteBlanche: { phrase: "Autumn Equinox Tasting", symbol: "Leaf" },
  manifesto: [],
  dishes: [sampleDish],
  totalCost: 12,
};

const mockUser: User = {
  id: "user-1",
  app_metadata: {},
  user_metadata: {},
  aud: "authenticated",
  created_at: new Date().toISOString(),
};

function createMockRepo(overrides: Partial<AccessRepository> = {}): AccessRepository {
  return {
    menu: vi.fn(async () => ({
      id: "menu-1",
      ownerId: "user-1",
      isShared: true,
      status: "saved" as const,
    })),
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
    subscription: vi.fn(async () => null),
    purchase: vi.fn(async () => null),
    ...overrides,
  };
}

describe("Item 3: Access Matrix & Client ContentCache Verification", () => {
  describe("1. Access-Matrix Resolver Decisions (Preserved Post-Optimization)", () => {
    it("Role 1: Free owner receives role='owner', recipe='teaser', reason='free_owner'", async () => {
      const repo = createMockRepo({
        subscription: vi.fn(async () => null),
        purchase: vi.fn(async () => null),
      });
      const resolver = createAccessResolver(repo);
      const decision = await resolver("user-1", "menu-1");

      expect(decision.role).toBe("owner");
      expect(decision.recipe).toBe("teaser");
      expect(decision.reason).toBe("free_owner");
      expect(decision.overview).toBe(true);
    });

    it("Role 2: Subscribed owner receives role='owner', recipe='full', reason='subscription'", async () => {
      const repo = createMockRepo({
        subscription: vi.fn(async () => ({
          tier: "home_chef" as const,
          status: "active" as const,
          currentPeriodEnd: new Date(Date.now() + 86400000).toISOString(),
        })),
        purchase: vi.fn(async () => null),
      });
      const resolver = createAccessResolver(repo);
      const decision = await resolver("user-1", "menu-1");

      expect(decision.role).toBe("owner");
      expect(decision.recipe).toBe("full");
      expect(decision.reason).toBe("subscription");
      expect(decision.overview).toBe(true);
    });

    it("Role 3: Paid-menu owner receives role='owner', recipe='full', reason='paid_menu'", async () => {
      const repo = createMockRepo({
        subscription: vi.fn(async () => null),
        purchase: vi.fn(async () => ({
          userId: "user-1",
          menuId: "menu-1",
          status: "paid" as const,
        })),
      });
      const resolver = createAccessResolver(repo);
      const decision = await resolver("user-1", "menu-1");

      expect(decision.role).toBe("owner");
      expect(decision.recipe).toBe("full");
      expect(decision.reason).toBe("paid_menu");
      expect(decision.overview).toBe(true);
    });

    it("Role 4: Shared-link viewer receives role='shared_viewer', recipe='none', reason='shared_overview'", async () => {
      const repo = createMockRepo({
        menu: vi.fn(async () => ({
          id: "menu-1",
          ownerId: "user-1",
          isShared: true,
          status: "saved" as const,
        })),
      });
      const resolver = createAccessResolver(repo);
      const decision = await resolver("viewer-user-2", "menu-1");

      expect(decision.role).toBe("shared_viewer");
      expect(decision.recipe).toBe("none");
      expect(decision.reason).toBe("shared_overview");
      expect(decision.overview).toBe(true);
    });

    it("Role 5: Anonymous viewer receives role='guest', recipe='none', reason='shared_overview'", async () => {
      const repo = createMockRepo({
        menu: vi.fn(async () => ({
          id: "menu-1",
          ownerId: "user-1",
          isShared: true,
          status: "saved" as const,
        })),
      });
      const resolver = createAccessResolver(repo);
      const decision = await resolver(null, "menu-1");

      expect(decision.role).toBe("guest");
      expect(decision.recipe).toBe("none");
      expect(decision.reason).toBe("shared_overview");
      expect(decision.overview).toBe(true);
    });
  });

  describe("2. Client ContentCache Invalidation & Teaser Safeguards", () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;
    let currentActions: ReturnType<typeof useMenuOutputActions> | null = null;

    beforeEach(() => {
      (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
        true;
      container = document.createElement("div");
      document.body.appendChild(container);
      root = createRoot(container);
      currentActions = null;
      mockNavigate.mockReset();
      mockInvoke.mockReset();
      mockRpc.mockReset();
      mockSubscriptionTier = "free";
      localStorage.clear();
    });

    afterEach(() => {
      act(() => {
        root.unmount();
      });
      container.remove();
    });

    function TestConsumer(props: {
      menu: GeneratedMenu;
      user: User | null;
      menuId?: string;
      isOwner?: boolean;
      purchased?: boolean;
      initialContent?: {
        mode: "none" | "teaser" | "full";
        dishes: Array<{ dish_index: number; recipe: unknown }>;
      };
    }) {
      const actions = useMenuOutputActions(props);
      currentActions = actions;
      return createElement("div", { "data-testid": "test-consumer" });
    }

    it("invalidates and refetches content when menuId changes", async () => {
      const initialContent = {
        mode: "teaser" as const,
        dishes: [{ dish_index: 0, recipe: { ingredients: ["Duck"], steps: ["Sear"] } }],
      };

      // 1. Mount with menu-1 and initialContent
      await act(async () => {
        root.render(
          createElement(TestConsumer, {
            menu: sampleMenu,
            user: mockUser,
            menuId: "menu-1",
            isOwner: true,
            purchased: false,
            initialContent,
          })
        );
      });

      // View recipe with menu-1 - uses cache, no invoke
      await act(async () => {
        await currentActions?.handleViewRecipe(sampleDish);
      });
      expect(mockInvoke).not.toHaveBeenCalled();

      // 2. Change menuId to menu-2 without initialContent
      mockInvoke.mockResolvedValueOnce({
        data: {
          content: {
            mode: "teaser",
            dishes: [{ dish_index: 0, recipe: { ingredients: ["Beef"], steps: ["Roast"] } }],
          },
        },
        error: null,
      });

      await act(async () => {
        root.render(
          createElement(TestConsumer, {
            menu: sampleMenu,
            user: mockUser,
            menuId: "menu-2",
            isOwner: true,
            purchased: false,
          })
        );
      });

      // View recipe with menu-2 - cache was invalidated, must invoke menu-content for menu-2
      await act(async () => {
        await currentActions?.handleViewRecipe(sampleDish);
      });
      expect(mockInvoke).toHaveBeenCalledWith("menu-content", { body: { menuId: "menu-2" } });
    });

    it("invalidates cache after purchase flips from false to true", async () => {
      const teaserContent = {
        mode: "teaser" as const,
        dishes: [{ dish_index: 0, recipe: { ingredients: ["Teaser ingredients"] } }],
      };

      // 1. Mount as unpurchased with teaserContent cached
      await act(async () => {
        root.render(
          createElement(TestConsumer, {
            menu: sampleMenu,
            user: mockUser,
            menuId: "menu-1",
            isOwner: true,
            purchased: false,
            initialContent: teaserContent,
          })
        );
      });

      // 2. Flip purchased to true (e.g. after webhook / return confirmation)
      mockInvoke.mockResolvedValueOnce({
        data: {
          content: {
            mode: "full",
            dishes: [
              {
                dish_index: 0,
                recipe: { ingredients: ["Full ingredients"], steps: ["Full steps"] },
              },
            ],
          },
        },
        error: null,
      });

      await act(async () => {
        root.render(
          createElement(TestConsumer, {
            menu: sampleMenu,
            user: mockUser,
            menuId: "menu-1",
            isOwner: true,
            purchased: true,
          })
        );
      });

      // View recipe - cache was wiped on purchase change, refetches full recipe content
      await act(async () => {
        await currentActions?.handleViewRecipe(sampleDish);
      });

      expect(mockInvoke).toHaveBeenCalledWith("menu-content", { body: { menuId: "menu-1" } });
      expect(currentActions?.showRecipeTeaser).toBe(false);
      expect(currentActions?.selectedDish?.recipe).toEqual({
        ingredients: ["Full ingredients"],
        steps: ["Full steps"],
        cookingTime: "",
        servings: "",
        tips: "",
      });
    });

    it("invalidates cache when sharing/clone completes", async () => {
      mockRpc.mockResolvedValueOnce({
        data: "new-cloned-menu-id",
        error: null,
      });

      // Mount as shared viewer of menu-1
      await act(async () => {
        root.render(
          createElement(TestConsumer, {
            menu: sampleMenu,
            user: mockUser,
            menuId: "menu-1",
            isOwner: false,
            purchased: false,
          })
        );
      });

      // Trigger save/clone
      await act(async () => {
        currentActions?.handleSaveMenu();
      });

      expect(mockRpc).toHaveBeenCalledWith("clone_shared_menu", { p_source: "menu-1" });
      expect(mockNavigate).toHaveBeenCalledWith("/menu/new-cloned-menu-id", { replace: true });
    });

    it("subscriber uses the subscription record tier to open full server recipe content", async () => {
      mockSubscriptionTier = "home_chef";
      await act(async () => {
        root.render(
          createElement(TestConsumer, {
            menu: sampleMenu,
            user: mockUser,
            menuId: "menu-1",
            isOwner: true,
            initialContent: {
              mode: "full",
              dishes: [
                {
                  dish_index: 0,
                  recipe: {
                    ingredients: ["Duck"],
                    steps: ["Sear"],
                    cookingTime: "35 min",
                    servings: "2",
                    tips: "Rest",
                  },
                },
              ],
            },
          })
        );
      });
      await act(async () => {
        await currentActions?.handleViewRecipe(sampleDish);
      });
      expect(currentActions?.showRecipeTeaser).toBe(false);
      expect(currentActions?.selectedDish?.recipe?.steps).toEqual(["Sear"]);
      expect(mockInvoke).not.toHaveBeenCalled();
    });

    it("normalizes unknown recipe fields without passing invalid array entries to the modal", async () => {
      await act(async () => {
        root.render(
          createElement(TestConsumer, {
            menu: sampleMenu,
            user: mockUser,
            menuId: "menu-1",
            isOwner: true,
            purchased: true,
            initialContent: {
              mode: "full",
              dishes: [
                {
                  dish_index: 0,
                  recipe: { ingredients: ["Duck", 42], steps: null, tips: { invalid: true } },
                },
              ],
            },
          })
        );
      });
      await act(async () => {
        await currentActions?.handleViewRecipe(sampleDish);
      });
      expect(currentActions?.selectedDish?.recipe).toEqual({
        ingredients: ["Duck"],
        steps: [],
        cookingTime: "",
        servings: "",
        tips: "",
      });
    });

    it("safeguard: never displays full recipe to free unpurchased user even if cache holds full recipes", async () => {
      // Free user without subscription and purchased = false
      mockSubscriptionTier = "free";

      const rogueOrStaleFullContent = {
        mode: "full" as const,
        dishes: [
          {
            dish_index: 0,
            recipe: {
              ingredients: ["Full secret ingredient"],
              steps: ["Full secret technique"],
            },
          },
        ],
      };

      await act(async () => {
        root.render(
          createElement(TestConsumer, {
            menu: sampleMenu,
            user: mockUser,
            menuId: "menu-1",
            isOwner: true,
            purchased: false,
            initialContent: rogueOrStaleFullContent,
          })
        );
      });

      // Attempt to view recipe
      await act(async () => {
        await currentActions?.handleViewRecipe(sampleDish);
      });

      // Safeguard: must force effectiveMode = "teaser" and showRecipeTeaser = true
      expect(currentActions?.showRecipeTeaser).toBe(true);
    });
  });
});
