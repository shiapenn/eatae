// @vitest-environment jsdom
/**
 * ## Modification Guide
 * Regression tests for MenuLibrary card badge placement and accessibility:
 * - Purchased and Shared/Private badges live in the card footer (not the title header row).
 * - Footer DOM order is strictly: Details button -> Shared/Private badge -> Purchased badge (when purchased) -> timestamp.
 * - Decorative Globe, Lock, BadgeCheck, and Clock icons carry aria-hidden="true".
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import { formatDate } from "@/lib/localeFormat";
import type { LibraryMenu } from "@/hooks/useMenuLibrary";
import MenuLibrary from "@/pages/MenuLibrary";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  user: { id: "owner-1" },
  libraryMenus: [] as LibraryMenu[],
  paidMenuIds: [] as string[],
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mocks.navigate };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table !== "saved_menus") {
        throw new Error(`Unexpected table: ${table}`);
      }
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => Promise.resolve({ data: mocks.libraryMenus, error: null }),
      };
      return chain;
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

const purchasedSharedMenu: LibraryMenu = {
  id: "menu-purchased-shared",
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

const unpurchasedPrivateMenu: LibraryMenu = {
  id: "menu-private-free",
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

function isStrictlyBefore(first: Node, second: Node): boolean {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("MenuLibrary card badge placement and accessibility", () => {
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

  const renderLibrary = async () => {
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
  };

  it("places sharing and purchased badges in the footer in strict order on a purchased + shared card", async () => {
    mocks.libraryMenus = [purchasedSharedMenu];
    mocks.paidMenuIds = [purchasedSharedMenu.id];

    await renderLibrary();

    const heading = container.querySelector("h2");
    expect(heading?.textContent).toBe(purchasedSharedMenu.menu_name);

    const card = heading!.closest("div.transition-shadow");
    expect(card).not.toBeNull();
    expect(card!.className.split(/\s+/)).toContain("min-w-0");

    const headerRow = heading!.parentElement!;
    expect(headerRow.querySelector('[data-testid="library-menu-sharing-badge"]')).toBeNull();
    expect(headerRow.querySelector('[data-testid="library-menu-purchased-badge"]')).toBeNull();

    const detailsButton = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.trim() === en.library.details
    );
    expect(detailsButton).toBeDefined();

    const footer = detailsButton!.closest("div.border-t");
    expect(footer).not.toBeNull();

    const sharingBadge = footer!.querySelector('[data-testid="library-menu-sharing-badge"]');
    const purchasedBadge = footer!.querySelector('[data-testid="library-menu-purchased-badge"]');
    expect(sharingBadge).not.toBeNull();
    expect(sharingBadge!.getAttribute("data-sharing-state")).toBe("shared");
    expect(purchasedBadge).not.toBeNull();

    const formattedTimestamp = formatDate(purchasedSharedMenu.created_at, "en", "datetime") ?? "";
    const timestampSpan = Array.from(footer!.querySelectorAll("span")).find(
      (el) => el.textContent?.trim() === formattedTimestamp && el.querySelector("svg") !== null
    );
    expect(timestampSpan).toBeDefined();

    expect(isStrictlyBefore(detailsButton!, sharingBadge!)).toBe(true);
    expect(isStrictlyBefore(sharingBadge!, purchasedBadge!)).toBe(true);
    expect(isStrictlyBefore(purchasedBadge!, timestampSpan!)).toBe(true);

    // Decorative Globe, BadgeCheck, and Clock icons must have aria-hidden="true"
    const globeIcon = sharingBadge!.querySelector("svg");
    const badgeCheckIcon = purchasedBadge!.querySelector("svg");
    const clockIcon = timestampSpan!.querySelector("svg");
    expect(globeIcon?.getAttribute("aria-hidden")).toBe("true");
    expect(badgeCheckIcon?.getAttribute("aria-hidden")).toBe("true");
    expect(clockIcon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("omits purchased badge and orders Details -> Private badge -> timestamp on an unpurchased + private card", async () => {
    mocks.libraryMenus = [unpurchasedPrivateMenu];
    mocks.paidMenuIds = [];

    await renderLibrary();

    const heading = container.querySelector("h2");
    expect(heading?.textContent).toBe(unpurchasedPrivateMenu.menu_name);

    const headerRow = heading!.parentElement!;
    expect(headerRow.querySelector('[data-testid="library-menu-sharing-badge"]')).toBeNull();
    expect(headerRow.querySelector('[data-testid="library-menu-purchased-badge"]')).toBeNull();
    expect(container.querySelector('[data-testid="library-menu-purchased-badge"]')).toBeNull();

    const detailsButton = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.trim() === en.library.details
    );
    expect(detailsButton).toBeDefined();

    const footer = detailsButton!.closest("div.border-t");
    expect(footer).not.toBeNull();

    const sharingBadge = footer!.querySelector('[data-testid="library-menu-sharing-badge"]');
    expect(sharingBadge).not.toBeNull();
    expect(sharingBadge!.getAttribute("data-sharing-state")).toBe("private");
    expect(sharingBadge!.textContent).toContain(en.shareMenu.statusPrivate);

    const formattedTimestamp =
      formatDate(unpurchasedPrivateMenu.created_at, "en", "datetime") ?? "";
    const timestampSpan = Array.from(footer!.querySelectorAll("span")).find(
      (el) => el.textContent?.trim() === formattedTimestamp && el.querySelector("svg") !== null
    );
    expect(timestampSpan).toBeDefined();

    expect(isStrictlyBefore(detailsButton!, sharingBadge!)).toBe(true);
    expect(isStrictlyBefore(sharingBadge!, timestampSpan!)).toBe(true);

    // Decorative Lock and Clock icons must have aria-hidden="true"
    const lockIcon = sharingBadge!.querySelector("svg");
    const clockIcon = timestampSpan!.querySelector("svg");
    expect(lockIcon?.getAttribute("aria-hidden")).toBe("true");
    expect(clockIcon?.getAttribute("aria-hidden")).toBe("true");
  });
});
