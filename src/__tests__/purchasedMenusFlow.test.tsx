/** ## Modification Guide: real page/cache with mocked transport; no production writes. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import AccountPurchasedMenus from "@/pages/AccountPurchasedMenus";
import { PURCHASED_MENU_SELECT, type PurchasedMenu } from "@/lib/purchasedMenus";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  usage: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner" }, loading: false }) }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ refreshUsage: mocks.usage }),
}));
vi.mock("@/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: en, language: "en" }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
const receipt: PurchasedMenu = {
  id: "receipt",
  menu_id: "menu",
  amount_cents: 299,
  currency: "USD",
  created_at: "2026-10-01T00:00:00Z",
  menu_title_snapshot: "Frost on Bough",
  saved_menus: {
    menu_name: "Frost on Bough",
    carte_blanche_phrase: "Frost",
    status: "deleted",
    deleted_at: "2026-10-29T00:00:00Z",
    purge_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  },
};
describe("Purchased Menus restore flow", () => {
  let root: Root;
  let container: HTMLDivElement;
  let client: QueryClient;
  let rows: PurchasedMenu[];
  const select = vi.fn();
  const filters = vi.fn();
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.clearAllMocks();
    rows = structuredClone([receipt]);
    const chain = {
      select: (value: string) => {
        select(value);
        return chain;
      },
      eq: (name: string, value: string) => {
        filters(name, value);
        return chain;
      },
      order: async () => ({ data: structuredClone(rows), error: null }),
    };
    mocks.from.mockReturnValue(chain);
    mocks.usage.mockResolvedValue(undefined);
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
  const render = async () => {
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(MemoryRouter, {}, createElement(AccountPurchasedMenus))
        )
      )
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  };
  const restoreButton = () =>
    Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(en.purchasedMenus.restore)
    );
  it("loads paid owner receipts with one joined query", async () => {
    await render();
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith("menu_purchases");
    expect(select).toHaveBeenCalledWith(PURCHASED_MENU_SELECT);
    expect(filters).toHaveBeenCalledWith("user_id", "owner");
    expect(filters).toHaveBeenCalledWith("status", "paid");
  });
  it("RPC-confirmed restore moves the same item to active without reload and refreshes usage", async () => {
    mocks.rpc.mockImplementation(async () => {
      const menu = rows[0].saved_menus;
      if (menu) {
        menu.status = "saved";
        menu.deleted_at = null;
        menu.purge_at = null;
      }
      return { data: { state: "restored", id: "menu" }, error: null };
    });
    await render();
    await act(async () => restoreButton()?.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("restore_saved_menu", { p_menu: "menu" });
    expect(
      client.getQueryData<PurchasedMenu[]>(["purchased-menus", "owner"])?.[0].saved_menus?.status
    ).toBe("saved");
    expect(mocks.usage).toHaveBeenCalledOnce();
    expect(mocks.success).toHaveBeenCalledWith(
      en.purchasedMenus.restoreSuccess,
      expect.objectContaining({
        action: expect.objectContaining({ label: en.purchasedMenus.viewMenu }),
      })
    );
  });
  for (const message of [
    "restore_not_paid",
    "restore_expired",
    "menu_not_found",
    "Failed to fetch",
  ])
    it(`${message} retains deleted state and does not refresh usage`, async () => {
      mocks.rpc.mockResolvedValue({ data: null, error: { message } });
      await render();
      await act(async () => restoreButton()?.click());
      expect(
        client.getQueryData<PurchasedMenu[]>(["purchased-menus", "owner"])?.[0].saved_menus?.status
      ).toBe("deleted");
      expect(mocks.error).toHaveBeenCalledOnce();
      expect(mocks.usage).not.toHaveBeenCalled();
    });
  it("permanently detached receipts cannot call restore", async () => {
    rows = [{ ...receipt, menu_id: null, saved_menus: null }];
    await render();
    expect(restoreButton()).toBeUndefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("expired receipts keep restore disabled", async () => {
    if (rows[0].saved_menus) rows[0].saved_menus.purge_at = new Date(Date.now() - 1).toISOString();
    await render();
    expect(restoreButton()?.disabled).toBe(true);
  });
});
