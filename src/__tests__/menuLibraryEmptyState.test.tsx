// @vitest-environment jsdom
/** ## Modification Guide: My Menus empty/populated/loading/error states and MenuDishList numeral column. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import MenuLibrary from "@/pages/MenuLibrary";
import { MenuDishList } from "@/components/menu-output/MenuDishList";
import type { LibraryMenu } from "@/hooks/useMenuLibrary";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  user: { id: "owner-1" },
  authLoading: false,
  menuQuery: {
    data: [] as LibraryMenu[],
    isPending: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  },
  purchasesQuery: {
    data: [] as string[],
    isPending: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  },
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mocks.navigate };
});
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user, loading: mocks.authLoading }),
}));
vi.mock("@/hooks/useMenuLibrary", () => ({
  menuLibraryKey: (id?: string) => ["menu-library", id],
  useMenuLibrary: () => mocks.menuQuery,
}));
vi.mock("@/hooks/useAccountPageData", () => ({
  usePaidMenuIds: () => mocks.purchasesQuery,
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

const sampleMenu: LibraryMenu = {
  id: "menu-1",
  menu_name: "Autumn Solstice",
  carte_blanche_phrase: "Still Waters",
  carte_blanche_symbol: null,
  dining_date: "2026-12-08",
  diners: 4,
  location: "San Francisco",
  budget: 85,
  currency: "USD",
  created_at: "2026-12-07T10:00:00Z",
  menu_data: {} as LibraryMenu["menu_data"],
  input_data: {} as LibraryMenu["input_data"],
};

describe("MenuLibrary empty, populated, loading, and error states", () => {
  let root: Root;
  let container: HTMLDivElement;
  let client: QueryClient;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    mocks.authLoading = false;
    mocks.menuQuery = {
      data: [],
      isPending: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    };
    mocks.purchasesQuery = {
      data: [],
      isPending: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    };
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

  const renderLibrary = async () => {
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(MemoryRouter, { initialEntries: ["/menu"] }, createElement(MenuLibrary))
        )
      )
    );
  };

  it("shows one centered Create button and hides the top-right Create button when empty", async () => {
    await renderLibrary();

    const empty = container.querySelector("[data-empty-state]");
    expect(empty).not.toBeNull();
    expect(empty?.className).toContain("text-center");
    expect(empty?.textContent).toContain(en.library.emptyTitle);
    expect(empty?.textContent).toContain(en.library.emptyDescription);

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent?.trim()).toBe(en.library.createFirst);
    expect(empty?.contains(buttons[0])).toBe(true);

    await act(async () => buttons[0].click());
    expect(mocks.navigate).toHaveBeenCalledWith("/", { state: { startInput: true } });
  });

  it("shows the top-right Create button and no empty state when menus exist", async () => {
    mocks.menuQuery.data = [sampleMenu];
    await renderLibrary();

    expect(container.querySelector("[data-empty-state]")).toBeNull();
    const createButtons = Array.from(container.querySelectorAll("button")).filter((b) =>
      b.textContent?.includes(en.library.createNew)
    );
    expect(createButtons).toHaveLength(1);
    expect(container.textContent).not.toContain(en.library.createFirst);

    await act(async () => createButtons[0].click());
    expect(mocks.navigate).toHaveBeenCalledWith("/", { state: { startInput: true } });
  });

  it("never shows the empty state while loading", async () => {
    mocks.menuQuery.isPending = true;
    await renderLibrary();

    expect(container.querySelector("[data-empty-state]")).toBeNull();
    expect(container.querySelector('[data-page-skeleton="library"]')).not.toBeNull();
  });

  it("never shows the empty state on query error", async () => {
    mocks.menuQuery.isError = true;
    await renderLibrary();

    expect(container.querySelector("[data-empty-state]")).toBeNull();
    expect(container.querySelector("[data-page-error]")).not.toBeNull();
  });
});

describe("MenuDishList hanging numeral layout", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("renders two-digit numerals in order, hanging in the left margin at lg+ and stacked above the title below lg", async () => {
    const dishes = [
      { name: "Dish One", intro: "Intro one", cost: 18 },
      { name: "Dish Two", intro: "Intro two", cost: 22 },
      {
        name: "Wood-Roasted Black Cod with Miso Glaze and Fennel Pollen Over Braised Leeks",
        intro: "Intro three",
        cost: 34,
      },
      { name: "Dish Four", intro: "Intro four", cost: 16 },
    ];

    await act(async () =>
      root.render(
        createElement(MenuDishList, {
          dishes,
          language: "en",
          symbol: "$",
          fontClass: "font-serif",
          onViewRecipe: vi.fn(),
        })
      )
    );

    const articles = Array.from(container.querySelectorAll("article"));
    expect(articles).toHaveLength(4);
    articles.forEach((article, idx) => {
      const expected = String(idx + 1).padStart(2, "0");
      expect(article.className).toContain("relative");

      const marginNumeral = article.querySelector('[data-dish-numeral="margin"]');
      expect(marginNumeral).not.toBeNull();
      expect(marginNumeral?.textContent).toBe(expected);
      expect(marginNumeral?.className).toContain("hidden");
      expect(marginNumeral?.className).toContain("lg:block");
      expect(marginNumeral?.className).toContain("right-full");
      expect(marginNumeral?.className).toContain("text-right");

      const compactNumeral = article.querySelector('[data-dish-numeral="compact"]');
      expect(compactNumeral).not.toBeNull();
      expect(compactNumeral?.textContent).toBe(expected);
      expect(compactNumeral?.className).toContain("block");
      expect(compactNumeral?.className).toContain("lg:hidden");

      const title = article.querySelector("h2");
      expect(title).not.toBeNull();
      // Compact numeral precedes the title in DOM order inside the dish body
      expect(
        compactNumeral!.compareDocumentPosition(title!) & Node.DOCUMENT_POSITION_FOLLOWING
      ).not.toBe(0);
    });
  });
});
