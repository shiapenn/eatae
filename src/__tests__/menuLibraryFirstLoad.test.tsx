// @vitest-environment jsdom
/** ## Modification Guide: /menu first-load regression tests (primary timeout budget, narrow column select, error + retry). */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import MenuLibrary from "@/pages/MenuLibrary";
import { PRIMARY_PAGE_TIMEOUT_MS } from "@/lib/pageData";

interface SavedMenuRow {
  id: string;
  menu_name: string;
  carte_blanche_phrase: string;
  carte_blanche_symbol: string | null;
  dining_date: string;
  diners: number;
  location: string;
  budget: number;
  currency: string;
  created_at: string;
}

type SavedMenusResult = { data: SavedMenuRow[] | null; error: { message: string } | null };

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  user: { id: "owner-1" },
  selectCalls: [] as string[],
  savedMenusHandler: vi.fn<() => Promise<SavedMenusResult>>(),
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

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table !== "saved_menus") {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select: (columns: string) => {
          mocks.selectCalls.push(columns);
          const chain = {
            eq: () => chain,
            order: () => mocks.savedMenusHandler(),
          };
          return chain;
        },
      };
    },
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user, loading: false }),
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

const sampleRow: SavedMenuRow = {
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
};

describe("MenuLibrary first load (/menu)", () => {
  let root: Root;
  let container: HTMLDivElement;
  let client: QueryClient;

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    mocks.selectCalls = [];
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
    vi.useRealTimers();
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
  };

  it("renders menus cleanly when saved_menus takes 3.5s (within the 15s primary budget) without showing an error", async () => {
    mocks.savedMenusHandler.mockImplementation(
      () =>
        new Promise<SavedMenusResult>((resolve) => {
          setTimeout(() => resolve({ data: [sampleRow], error: null }), 3500);
        })
    );

    await renderLibrary();

    // Still loading at 3.2s — must not prematurely fail at the 3s secondary timeout
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3200);
    });
    expect(container.querySelector("[data-page-error]")).toBeNull();
    expect(container.querySelector('[data-page-skeleton="library"]')).not.toBeNull();

    // Resolves at 3.5s
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    expect(container.querySelector("[data-page-error]")).toBeNull();
    expect(container.querySelector('[data-page-skeleton="library"]')).toBeNull();
    expect(container.textContent).toContain("Autumn Solstice");
  });

  it("selects only library display columns and never requests *, menu_data, input_data, or generation_meta", async () => {
    mocks.savedMenusHandler.mockResolvedValue({ data: [sampleRow], error: null });

    await renderLibrary();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(mocks.selectCalls.length).toBeGreaterThan(0);
    for (const cols of mocks.selectCalls) {
      const normalized = cols.replace(/\s+/g, "");
      expect(normalized).not.toBe("*");
      expect(normalized).not.toContain("*");
      const fields = normalized.split(",");
      expect(fields).not.toContain("menu_data");
      expect(fields).not.toContain("input_data");
      expect(fields).not.toContain("generation_meta");
      expect(fields).toEqual(
        expect.arrayContaining([
          "id",
          "menu_name",
          "carte_blanche_phrase",
          "carte_blanche_symbol",
          "dining_date",
          "diners",
          "location",
          "budget",
          "currency",
          "created_at",
        ])
      );
    }
  });

  it("shows [data-page-error] on Supabase error and recovers when Retry is clicked", async () => {
    let shouldFail = true;
    mocks.savedMenusHandler.mockImplementation(async () => {
      if (shouldFail) {
        return { data: null, error: { message: "PostgREST upstream unavailable" } };
      }
      return { data: [sampleRow], error: null };
    });

    await renderLibrary();
    // Advance past quietPageRead's 250ms retry delay
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    const errorBanner = container.querySelector("[data-page-error]");
    expect(errorBanner).not.toBeNull();
    const retryButton = Array.from(errorBanner!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(en.common.retry)
    );
    expect(retryButton).toBeDefined();

    shouldFail = false;
    await act(async () => {
      retryButton!.click();
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(container.querySelector("[data-page-error]")).toBeNull();
    expect(container.textContent).toContain("Autumn Solstice");
  });

  it("shows [data-page-error] when saved_menus exceeds the 15s primary budget and recovers on Retry", async () => {
    let hung = true;
    mocks.savedMenusHandler.mockImplementation(() => {
      if (hung) {
        return new Promise<SavedMenusResult>(() => {
          // Intentionally never resolves to simulate a stalled request
        });
      }
      return Promise.resolve({ data: [sampleRow], error: null });
    });

    await renderLibrary();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PRIMARY_PAGE_TIMEOUT_MS + 100);
    });

    const errorBanner = container.querySelector("[data-page-error]");
    expect(errorBanner).not.toBeNull();
    const retryButton = Array.from(errorBanner!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(en.common.retry)
    );
    expect(retryButton).toBeDefined();

    hung = false;
    await act(async () => {
      retryButton!.click();
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(container.querySelector("[data-page-error]")).toBeNull();
    expect(container.textContent).toContain("Autumn Solstice");
  });
});
