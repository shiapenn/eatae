// @vitest-environment jsdom
/**
 * ## Modification Guide
 * WP-6: Visible, reversible sharing — verifies Private/Shared badges on MenuView and MenuLibrary,
 * pre-publish copy, Stop sharing RPC & cache invalidation, RPC failure safety, Safari/iOS
 * ClipboardItem async copy + writeText fallback, and SQL migration safeguards.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import type { GeneratedMenu, MenuInput } from "@/types/menu";
import type { LibraryMenu } from "@/hooks/useMenuLibrary";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  user: { id: "owner-1" } as { id: string } | null,
  rpc: vi.fn(),
  invoke: vi.fn(),
  appSettingsData: { value: "https://eatae.app" } as { value: string } | null,
  libraryMenus: [] as LibraryMenu[],
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mocks.rpc(...args),
    functions: { invoke: (...args: unknown[]) => mocks.invoke(...args) },
    from: (table: string) => {
      if (table === "app_settings") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: () => Promise.resolve({ data: mocks.appSettingsData, error: null }),
        };
        return chain;
      }
      if (table === "saved_menus") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: () => Promise.resolve({ data: mocks.libraryMenus, error: null }),
        };
        return chain;
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    error: (...args: unknown[]) => mocks.toastError(...args),
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user, loading: false }),
}));

vi.mock("@/hooks/useAccountPageData", () => ({
  usePaidMenuIds: () => ({
    data: [],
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
  useLanguage: () => ({
    t: mocks.language === "zh" ? zh : en,
    language: mocks.language,
  }),
}));

vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/AuthModal", () => ({ AuthModal: () => null }));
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
vi.mock("@/components/menu-output/MenuModalsStack", () => ({
  MenuModalsStack: () => null,
}));
vi.mock("@/components/menu-output/MenuActionsBar", () => ({
  MenuActionsBar: ({ menu, input, menuId, isOwner }: Record<string, unknown>) =>
    createElement(
      "div",
      { "data-testid": "mock-menu-actions-bar" },
      createElement(ShareMenuPopover, {
        menu: menu as GeneratedMenu,
        input: input as MenuInput,
        menuId: menuId as string,
        isOwner: isOwner as boolean,
      })
    ),
}));

import { ShareMenuPopover } from "@/components/ShareMenuPopover";
import MenuView from "@/pages/MenuView";
import MenuLibrary from "@/pages/MenuLibrary";
import { menuLibraryKey } from "@/hooks/useMenuLibrary";

const sampleMenu: GeneratedMenu = {
  carteBlanche: {
    phrase: "Still Waters",
    phraseCn: "静水流深",
    symbol: "❖",
  },
  manifesto: ["A calm autumn dinner."],
  dishes: [
    {
      name: "Braised Short Rib",
      nameCn: "红烧牛小排",
      description: "Tender beef",
      descriptionCn: "鲜嫩牛肉",
      course: "main",
      estimatedCost: 40,
      prepTime: "30m",
      cookTime: "2h",
      difficulty: "medium",
      ingredients: [],
      instructions: [],
      chefsTips: "",
    },
  ],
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

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("WP-6: Visible, reversible sharing", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    mocks.language = "en";
    mocks.user = { id: "owner-1" };
    mocks.appSettingsData = { value: "https://eatae.app" };
    mocks.libraryMenus = [];
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("shows Private status and pre-publish copy when private, and hides Stop sharing", async () => {
    await act(async () => {
      root.render(
        createElement(ShareMenuPopover, {
          menu: sampleMenu,
          input: sampleInput,
          menuId: "menu-private-1",
          isShared: false,
          isOwner: true,
        })
      );
    });

    const status = container.querySelector('[data-testid="share-popover-status"]');
    expect(status?.getAttribute("data-sharing-state")).toBe("private");
    expect(status?.textContent).toContain(en.shareMenu.statusPrivate);
    expect(container.textContent).toContain(en.shareMenu.previewDisclosure);

    const copyBtn = container.querySelector('[data-testid="share-copy-link-button"]');
    expect(copyBtn?.textContent).toContain(en.shareMenu.makePublicAndCopyLink);
    expect(container.querySelector('[data-testid="share-stop-sharing-button"]')).toBeNull();
  });

  it("shows Shared status, Copy menu link, and Stop sharing when already shared, and copies without calling set_menu_shared", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("ClipboardItem", undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    await act(async () => {
      root.render(
        createElement(ShareMenuPopover, {
          menu: sampleMenu,
          input: sampleInput,
          menuId: "menu-shared-1",
          isShared: true,
          isOwner: true,
        })
      );
    });
    await flush();

    const status = container.querySelector('[data-testid="share-popover-status"]');
    expect(status?.getAttribute("data-sharing-state")).toBe("shared");
    expect(status?.textContent).toContain(en.shareMenu.statusShared);

    const copyBtn = container.querySelector(
      '[data-testid="share-copy-link-button"]'
    ) as HTMLButtonElement;
    expect(copyBtn.textContent).toContain(en.shareMenu.copyMenuLink);
    expect(container.querySelector('[data-testid="share-stop-sharing-button"]')).not.toBeNull();

    await act(async () => {
      copyBtn.click();
    });
    await flush();

    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain("/menu/menu-shared-1");
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.messages.linkCopied);
  });

  it("uses Safari/iOS ClipboardItem async copy path when publishing a private menu", async () => {
    const clipboardItems: Array<Record<string, Blob | Promise<Blob>>> = [];
    class MockClipboardItem {
      data: Record<string, Blob | Promise<Blob>>;
      constructor(data: Record<string, Blob | Promise<Blob>>) {
        this.data = data;
        clipboardItems.push(data);
      }
    }
    const write = vi.fn(async (items: MockClipboardItem[]) => {
      const blobOrPromise = items[0].data["text/plain"];
      const blob = await blobOrPromise;
      expect(blob).toBeInstanceOf(Blob);
    });

    vi.stubGlobal("ClipboardItem", MockClipboardItem);
    Object.defineProperty(navigator, "clipboard", {
      value: { write, writeText: vi.fn() },
      configurable: true,
    });

    mocks.rpc.mockResolvedValue({ data: true, error: null });
    const onSharedChange = vi.fn();

    await act(async () => {
      root.render(
        createElement(ShareMenuPopover, {
          menu: sampleMenu,
          input: sampleInput,
          menuId: "menu-safari-1",
          isShared: false,
          onSharedChange,
          isOwner: true,
        })
      );
    });

    const copyBtn = container.querySelector(
      '[data-testid="share-copy-link-button"]'
    ) as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
    });
    await flush();

    expect(mocks.rpc).toHaveBeenCalledWith("set_menu_shared", { p_menu: "menu-safari-1" });
    expect(write).toHaveBeenCalledTimes(1);
    expect(clipboardItems).toHaveLength(1);
    expect(onSharedChange).toHaveBeenCalledWith(true);
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.messages.menuSharedAndCopied);
  });

  it("falls back to navigator.clipboard.writeText when ClipboardItem is unavailable", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("ClipboardItem", undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    mocks.rpc.mockResolvedValue({ data: true, error: null });
    const onSharedChange = vi.fn();

    await act(async () => {
      root.render(
        createElement(ShareMenuPopover, {
          menu: sampleMenu,
          input: sampleInput,
          menuId: "menu-fallback-1",
          isShared: false,
          onSharedChange,
          isOwner: true,
        })
      );
    });

    const copyBtn = container.querySelector(
      '[data-testid="share-copy-link-button"]'
    ) as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
    });
    await flush();

    expect(mocks.rpc).toHaveBeenCalledWith("set_menu_shared", { p_menu: "menu-fallback-1" });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain("/menu/menu-fallback-1");
    expect(onSharedChange).toHaveBeenCalledWith(true);
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.messages.menuSharedAndCopied);
  });

  it("never reports copied-and-shared and keeps state Private when set_menu_shared RPC fails", async () => {
    class MockClipboardItem {
      data: Record<string, Blob | Promise<Blob>>;
      constructor(data: Record<string, Blob | Promise<Blob>>) {
        this.data = data;
      }
    }
    const write = vi.fn(async (items: MockClipboardItem[]) => {
      await items[0].data["text/plain"];
    });
    vi.stubGlobal("ClipboardItem", MockClipboardItem);
    Object.defineProperty(navigator, "clipboard", {
      value: { write, writeText: vi.fn() },
      configurable: true,
    });

    mocks.rpc.mockResolvedValue({ data: null, error: { message: "menu_not_found" } });
    const onSharedChange = vi.fn();

    function Harness() {
      const [shared, setShared] = useState(false);
      return createElement(ShareMenuPopover, {
        menu: sampleMenu,
        input: sampleInput,
        menuId: "menu-fail-share",
        isShared: shared,
        onSharedChange: (next) => {
          onSharedChange(next);
          setShared(next);
        },
        isOwner: true,
      });
    }

    await act(async () => {
      root.render(createElement(Harness));
    });

    const copyBtn = container.querySelector(
      '[data-testid="share-copy-link-button"]'
    ) as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
    });
    await flush();

    expect(onSharedChange).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(en.messages.failedToShareMenu);
    expect(
      container
        .querySelector('[data-testid="share-popover-status"]')
        ?.getAttribute("data-sharing-state")
    ).toBe("private");
  });

  it("invokes set_menu_unshared on Stop sharing and transitions state to Private", async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    const onSharedChange = vi.fn();

    function Harness() {
      const [shared, setShared] = useState(true);
      return createElement(ShareMenuPopover, {
        menu: sampleMenu,
        input: sampleInput,
        menuId: "menu-stop-1",
        isShared: shared,
        onSharedChange: (next) => {
          onSharedChange(next);
          setShared(next);
        },
        isOwner: true,
      });
    }

    await act(async () => {
      root.render(createElement(Harness));
    });

    const stopBtn = container.querySelector(
      '[data-testid="share-stop-sharing-button"]'
    ) as HTMLButtonElement;
    await act(async () => {
      stopBtn.click();
    });
    await flush();

    expect(mocks.rpc).toHaveBeenCalledWith("set_menu_unshared", { p_menu: "menu-stop-1" });
    expect(onSharedChange).toHaveBeenCalledWith(false);
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.messages.sharingStopped);
    expect(
      container
        .querySelector('[data-testid="share-popover-status"]')
        ?.getAttribute("data-sharing-state")
    ).toBe("private");
  });

  it("keeps state Shared and shows error toast when set_menu_unshared RPC fails", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "menu_not_found" } });
    const onSharedChange = vi.fn();

    function Harness() {
      const [shared, setShared] = useState(true);
      return createElement(ShareMenuPopover, {
        menu: sampleMenu,
        input: sampleInput,
        menuId: "menu-stop-fail",
        isShared: shared,
        onSharedChange: (next) => {
          onSharedChange(next);
          setShared(next);
        },
        isOwner: true,
      });
    }

    await act(async () => {
      root.render(createElement(Harness));
    });

    const stopBtn = container.querySelector(
      '[data-testid="share-stop-sharing-button"]'
    ) as HTMLButtonElement;
    await act(async () => {
      stopBtn.click();
    });
    await flush();

    expect(onSharedChange).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(en.messages.failedToStopSharing);
    expect(
      container
        .querySelector('[data-testid="share-popover-status"]')
        ?.getAttribute("data-sharing-state")
    ).toBe("shared");
  });

  it("renders owner-only sharing badge on MenuView, updates on Stop sharing, invalidates library cache, and hides badge for guests", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    mocks.invoke.mockResolvedValue({
      data: {
        menu: {
          id: "menu-view-1",
          menu_data: sampleMenu,
          input_data: sampleInput,
          currency: "USD",
          diners: 4,
          language: "en",
          is_shared: true,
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

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(
            MemoryRouter,
            { initialEntries: ["/menu/menu-view-1"] },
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

    const badge = container.querySelector('[data-testid="menu-view-sharing-badge"]');
    expect(badge?.getAttribute("data-sharing-state")).toBe("shared");
    expect(badge?.textContent).toContain(en.shareMenu.statusShared);

    // Stop sharing from inside MenuView updates badge to Private and invalidates menuLibraryKey
    const stopBtn = container.querySelector(
      '[data-testid="share-stop-sharing-button"]'
    ) as HTMLButtonElement;
    await act(async () => {
      stopBtn.click();
    });
    await flush();

    expect(
      container
        .querySelector('[data-testid="menu-view-sharing-badge"]')
        ?.getAttribute("data-sharing-state")
    ).toBe("private");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: menuLibraryKey("owner-1") });

    // Guest view: is_owner === false hides the owner sharing badge
    mocks.user = null;
    mocks.invoke.mockResolvedValue({
      data: {
        menu: {
          id: "menu-view-guest",
          menu_data: sampleMenu,
          input_data: sampleInput,
          currency: "USD",
          diners: 4,
          language: "en",
          is_shared: true,
          status: "saved",
          carte_blanche_phrase: "Still Waters",
          location: "San Francisco",
          dining_date: "2026-12-08",
          is_owner: false,
        },
        content: { mode: "none", dishes: [] },
        access: { reason: "shared" },
      },
      error: null,
    });

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(
            MemoryRouter,
            { initialEntries: ["/menu/menu-view-guest"] },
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

    expect(container.querySelector('[data-testid="menu-view-sharing-badge"]')).toBeNull();
  });

  it("renders Private and Shared badges on MenuLibrary cards, including restored menus with is_shared=false", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mocks.libraryMenus = [
      {
        id: "menu-shared",
        menu_name: "Shared Feast",
        carte_blanche_phrase: "Shared Feast",
        carte_blanche_symbol: null,
        dining_date: "2026-12-08",
        diners: 4,
        location: "San Francisco",
        budget: 85,
        currency: "USD",
        is_shared: true,
        created_at: "2026-12-07T10:00:00Z",
      },
      {
        id: "menu-restored-private",
        menu_name: "Restored Dinner",
        carte_blanche_phrase: "Restored Dinner",
        carte_blanche_symbol: null,
        dining_date: "2026-12-09",
        diners: 2,
        location: "Tokyo",
        budget: 60,
        currency: "USD",
        is_shared: false,
        created_at: "2026-12-07T11:00:00Z",
      },
    ];

    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(MemoryRouter, { initialEntries: ["/menu"] }, createElement(MenuLibrary))
        )
      );
    });
    await flush();

    const badges = Array.from(
      container.querySelectorAll('[data-testid="library-menu-sharing-badge"]')
    );
    expect(badges).toHaveLength(2);
    expect(badges[0].getAttribute("data-sharing-state")).toBe("shared");
    expect(badges[0].textContent).toContain(en.shareMenu.statusShared);
    expect(badges[1].getAttribute("data-sharing-state")).toBe("private");
    expect(badges[1].textContent).toContain(en.shareMenu.statusPrivate);
  });

  it("enforces owner-only security safeguards for set_menu_unshared in baseline migration", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261223000000_baseline.sql"),
      "utf8"
    );
    const fnMatch = sql.match(
      /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.set_menu_unshared\(p_menu uuid\)[\s\S]*?\$\$;/i
    );
    expect(fnMatch).not.toBeNull();
    const fnSql = fnMatch![0];
    expect(fnSql).toContain("SECURITY DEFINER");
    expect(fnSql).toMatch(/SET search_path\s*(?:=|TO)\s*'?public'?,\s*'?pg_temp'?/i);
    expect(fnSql).toContain("auth.uid()");
    expect(fnSql).toContain("status = 'saved'");
    expect(fnSql).toContain("is_shared = false");

    const aclMatch = sql.match(
      /REVOKE ALL ON FUNCTION public\.set_menu_unshared\(p_menu uuid\)[^\n]*(?:\nGRANT ALL ON FUNCTION public\.set_menu_unshared\(p_menu uuid\)[^\n]*)*/
    );
    expect(aclMatch).not.toBeNull();
    const aclSql = aclMatch![0];
    expect(aclSql).toContain(
      "REVOKE ALL ON FUNCTION public.set_menu_unshared(p_menu uuid) FROM PUBLIC, anon"
    );
    expect(aclSql).toContain(
      "GRANT ALL ON FUNCTION public.set_menu_unshared(p_menu uuid) TO authenticated"
    );
    expect(aclSql).not.toContain("TO anon;");
  });
});
