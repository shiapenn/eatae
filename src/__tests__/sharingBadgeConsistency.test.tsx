// @vitest-environment jsdom
/**
 * ## Modification Guide
 * Regression tests for Sharing Badge style consistency and `select-none`:
 * - MenuLibrary, MenuView, and ShareMenuPopover use the exact same badge className
 *   for both Shared and Private states (muted styling + select-none).
 * - Globe and Lock icons share `text-muted-foreground` so Shared and Private differ
 *   only in icon and text.
 * - MenuLibrary's Purchased badge also includes `select-none`.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import type { GeneratedMenu, MenuInput } from "@/types/menu";
import type { LibraryMenu } from "@/hooks/useMenuLibrary";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  user: { id: "owner-1" },
  libraryMenus: [] as LibraryMenu[],
  paidMenuIds: [] as string[],
  invoke: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mocks.navigate };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mocks.rpc(...args),
    functions: { invoke: (...args: unknown[]) => mocks.invoke(...args) },
    from: (table: string) => {
      if (table === "saved_menus") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: () => Promise.resolve({ data: mocks.libraryMenus, error: null }),
        };
        return chain;
      }
      if (table === "app_settings") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: () => Promise.resolve({ data: { value: "https://eatae.app" }, error: null }),
        };
        return chain;
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user, loading: false }),
}));

vi.mock("@/hooks/useAccountPageData", () => ({
  usePaidMenuIds: () => ({
    data: mocks.paidMenuIds,
    isPending: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ refreshUsage: vi.fn() }),
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: en, language: "en" }),
}));

vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
vi.mock("@/hooks/useMenuOutputActions", () => ({
  useMenuOutputActions: () => ({
    isSaving: false,
    handleSaveMenu: vi.fn(),
    handleExportPDF: vi.fn(),
    handleViewRecipe: vi.fn(),
  }),
}));
vi.mock("@/components/MenuFeedback", () => ({
  useMenuFeedback: () => ({}),
}));
vi.mock("@/components/menu-output/MenuDishList", () => ({
  MenuDishList: () => null,
}));
vi.mock("@/components/menu-output/MenuActionsBar", () => ({
  MenuActionsBar: () => null,
}));
vi.mock("@/components/menu-output/MenuModalsStack", () => ({
  MenuModalsStack: () => null,
}));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => createElement("div", null, children),
  TooltipTrigger: ({ children }: { children: React.ReactNode }) =>
    createElement("div", null, children),
  TooltipContent: () => null,
}));
vi.mock("@/components/ui/popover", () => ({
  Popover: ({ children }: { children: React.ReactNode }) => createElement("div", null, children),
  PopoverTrigger: ({ children }: { children: React.ReactNode }) =>
    createElement("div", null, children),
  PopoverContent: ({ children }: { children: React.ReactNode }) =>
    createElement("div", { "data-testid": "popover-content" }, children),
}));

import MenuLibrary from "@/pages/MenuLibrary";
import MenuView from "@/pages/MenuView";
import { ShareMenuPopover } from "@/components/ShareMenuPopover";

const sharedLibraryMenu: LibraryMenu = {
  id: "menu-shared",
  menu_name: "Autumn Solstice Tasting",
  carte_blanche_phrase: "Still Waters",
  carte_blanche_symbol: "❖",
  dining_date: "2026-12-08",
  diners: 4,
  location: "San Francisco",
  budget: 85,
  currency: "USD",
  created_at: "2026-12-07T10:00:00Z",
  is_shared: true,
};

const privateLibraryMenu: LibraryMenu = {
  id: "menu-private",
  menu_name: "Winter Hearth Supper",
  carte_blanche_phrase: "Warm Ember",
  carte_blanche_symbol: null,
  dining_date: "2026-12-15",
  diners: 2,
  location: "Seattle",
  budget: 60,
  currency: "USD",
  created_at: "2026-12-09T18:30:00Z",
  is_shared: false,
};

const sampleMenu: GeneratedMenu = {
  carteBlanche: {
    phrase: "Still Waters",
    phraseCn: "静水流深",
    symbol: "❖",
  },
  manifesto: ["A calm autumn dinner."],
  dishes: [],
  totalCost: 120,
} as unknown as GeneratedMenu;

const sampleInput: MenuInput = {
  location: "San Francisco",
  date: "2026-12-08",
  persons: 4,
  budget: 30,
  currency: "USD",
  language: "en",
  devices: [],
  specialIngredient: "",
};

function classTokens(el: Element | null): string[] {
  return (el?.getAttribute("class") ?? "").trim().split(/\s+/).filter(Boolean);
}

function assertAlignedSharingBadges(sharedBadge: Element | null, privateBadge: Element | null) {
  expect(sharedBadge).not.toBeNull();
  expect(privateBadge).not.toBeNull();

  // Exact same className for Shared and Private
  expect(sharedBadge!.className).toBe(privateBadge!.className);

  const tokens = classTokens(sharedBadge);
  expect(tokens).toContain("text-muted-foreground");
  expect(tokens).toContain("bg-muted");
  expect(tokens).toContain("border-border");
  expect(tokens).toContain("select-none");

  // Text differs between Shared and Private
  expect(sharedBadge!.textContent?.trim()).toBe(en.shareMenu.statusShared);
  expect(privateBadge!.textContent?.trim()).toBe(en.shareMenu.statusPrivate);

  // Icons share text-muted-foreground and differ only in icon glyph
  const sharedIcon = sharedBadge!.querySelector("svg");
  const privateIcon = privateBadge!.querySelector("svg");
  expect(sharedIcon).not.toBeNull();
  expect(privateIcon).not.toBeNull();

  const sharedIconClasses = classTokens(sharedIcon);
  const privateIconClasses = classTokens(privateIcon);
  expect(sharedIconClasses).toContain("text-muted-foreground");
  expect(privateIconClasses).toContain("text-muted-foreground");
  expect(sharedIconClasses).not.toContain("text-charcoal");
  expect(sharedIconClasses).toContain("lucide-globe");
  expect(privateIconClasses).toContain("lucide-lock");
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("Sharing badge style and select-none consistency", () => {
  let root: Root;
  let container: HTMLDivElement;
  let client: QueryClient;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    mocks.libraryMenus = [];
    mocks.paidMenuIds = [];
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
  });

  it("aligns Shared and Private badges and adds select-none to Purchased badge in MenuLibrary", async () => {
    mocks.libraryMenus = [sharedLibraryMenu, privateLibraryMenu];
    mocks.paidMenuIds = [sharedLibraryMenu.id];

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(MemoryRouter, { initialEntries: ["/menu"] }, createElement(MenuLibrary))
        )
      );
    });
    await flush();

    const sharedBadge = container.querySelector(
      '[data-testid="library-menu-sharing-badge"][data-sharing-state="shared"]'
    );
    const privateBadge = container.querySelector(
      '[data-testid="library-menu-sharing-badge"][data-sharing-state="private"]'
    );
    assertAlignedSharingBadges(sharedBadge, privateBadge);

    const purchasedBadge = container.querySelector('[data-testid="library-menu-purchased-badge"]');
    expect(purchasedBadge).not.toBeNull();
    expect(classTokens(purchasedBadge)).toContain("select-none");
  });

  it("aligns Shared and Private badges in MenuView", async () => {
    const renderMenuView = async (menuId: string, isShared: boolean) => {
      mocks.invoke.mockResolvedValue({
        data: {
          menu: {
            id: menuId,
            menu_data: sampleMenu,
            input_data: sampleInput,
            currency: "USD",
            diners: 4,
            language: "en",
            is_shared: isShared,
            status: "saved",
            carte_blanche_phrase: "Still Waters",
            location: "San Francisco",
            dining_date: "2026-12-08",
            is_owner: true,
          },
          content: { mode: "full", dishes: [] },
          access: { reason: "owner" },
        },
        error: null,
      });

      const localContainer = document.createElement("div");
      document.body.appendChild(localContainer);
      const localRoot = createRoot(localContainer);
      const localClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

      await act(async () => {
        localRoot.render(
          createElement(
            QueryClientProvider,
            { client: localClient },
            createElement(
              MemoryRouter,
              { initialEntries: [`/menu/${menuId}`] },
              createElement(
                Routes,
                {},
                createElement(Route, { path: "/menu/:menuId", element: createElement(MenuView) })
              )
            )
          )
        );
      });
      await flush();

      return {
        badge: localContainer.querySelector('[data-testid="menu-view-sharing-badge"]'),
        cleanup: async () => {
          await act(async () => localRoot.unmount());
          localClient.clear();
          localContainer.remove();
        },
      };
    };

    const shared = await renderMenuView("menu-view-shared", true);
    const priv = await renderMenuView("menu-view-private", false);

    try {
      assertAlignedSharingBadges(shared.badge, priv.badge);
    } finally {
      await shared.cleanup();
      await priv.cleanup();
    }
  });

  it("aligns Shared and Private badges in ShareMenuPopover", async () => {
    await act(async () => {
      root.render(
        createElement(
          "div",
          null,
          createElement(ShareMenuPopover, {
            menu: sampleMenu,
            input: sampleInput,
            menuId: "popover-shared",
            isShared: true,
            isOwner: true,
          }),
          createElement(ShareMenuPopover, {
            menu: sampleMenu,
            input: sampleInput,
            menuId: "popover-private",
            isShared: false,
            isOwner: true,
          })
        )
      );
    });
    await flush();

    const sharedBadge = container.querySelector(
      '[data-testid="share-popover-status"][data-sharing-state="shared"] span'
    );
    const privateBadge = container.querySelector(
      '[data-testid="share-popover-status"][data-sharing-state="private"] span'
    );
    assertAlignedSharingBadges(sharedBadge, privateBadge);
  });
});
