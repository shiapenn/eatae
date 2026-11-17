// @vitest-environment jsdom
/** ## Modification Guide: real page/cache with mocked transport; no production writes. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import AccountPurchasedMenus from "@/pages/AccountPurchasedMenus";
import { PURCHASED_MENU_SELECT, type PurchasedMenu } from "@/lib/purchasedMenus";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  refund: vi.fn(),
  from: vi.fn(),
  usage: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  invoke: vi.fn(),
  language: "en",
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "owner" }, loading: false }) }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ refreshUsage: mocks.usage }),
}));
vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: mocks.language === "zh" ? zh : en, language: mocks.language }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    // The backend refund decision has its own mock so restore assertions stay exact.
    rpc: (name: string, args?: unknown) =>
      name === "my_refund_eligibility" ? mocks.refund() : mocks.rpc(name, args),
    from: mocks.from,
    functions: { invoke: mocks.invoke },
  },
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/legal", () => ({ LegalFooter: () => null }));
vi.mock("@/components/Seo", () => ({ Seo: () => null }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
const receipt: PurchasedMenu = {
  id: "receipt",
  status: "paid",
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
const refundResult = (pass: Record<string, unknown> = {}) => ({
  asOf: "2026-10-05T00:00:00Z",
  subscription: null,
  menuPasses: [
    {
      purchaseId: "receipt",
      menuId: "menu",
      menuTitle: "Frost on Bough",
      status: "paid",
      purchasedAt: "2026-10-01T00:00:00Z",
      daysSincePurchase: 4,
      boughtDuringSubscription: false,
      exportedSincePurchase: false,
      eligible: true,
      reason: "eligible",
      ...pass,
    },
  ],
});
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
    vi.spyOn(window, "open").mockReturnValue({
      location: { href: "about:blank" },
      close: vi.fn(),
      opener: null,
    } as unknown as Window);
    mocks.language = "en";
    mocks.refund.mockResolvedValue({ data: refundResult(), error: null });
    mocks.invoke.mockResolvedValue({ data: { receipt_url: null }, error: null });
    rows = structuredClone([receipt]);
    const chain = {
      update: () => chain,
      select: (value: string) => {
        select(value);
        if (value === "menu_name,carte_blanche_phrase,status,deleted_at,purge_at") {
          const menu = rows[0]?.saved_menus;
          if (menu) {
            menu.status = "deleted";
            menu.deleted_at = new Date().toISOString();
            menu.purge_at = new Date(Date.now() + 30 * 86_400_000).toISOString();
          }
          return Promise.resolve({ data: [menu], error: null });
        }
        return chain;
      },
      eq: (name: string, value: string) => {
        filters(name, value);
        return chain;
      },
      in: (name: string, value: string[]) => {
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
    vi.restoreAllMocks();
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
  const clickText = async (text: string) => {
    const scope = document.querySelector('[role="alertdialog"]') ?? container;
    const button = Array.from(scope.querySelectorAll("button")).find(
      (item) => item.textContent === text
    );
    expect(button).toBeDefined();
    await act(async () => button?.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  };
  it("active receipt performs no request on load and exactly one on click with a synchronous tab", async () => {
    if (rows[0].saved_menus) rows[0].saved_menus.status = "saved";
    mocks.invoke.mockResolvedValue({
      data: { receipt_url: "https://pay.stripe.com/receipts/fixture" },
      error: null,
    });
    await render();
    expect(mocks.invoke).not.toHaveBeenCalled();
    await clickText(en.purchasedMenus.receipt);
    expect(window.open).toHaveBeenCalledExactlyOnceWith("about:blank", "_blank");
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).toHaveBeenCalledWith("get-purchase-receipt", {
      body: { purchaseId: "receipt" },
    });
    const tab = vi.mocked(window.open).mock.results[0].value;
    expect(tab?.location.href).toBe("https://pay.stripe.com/receipts/fixture");
    expect(vi.mocked(window.open).mock.invocationCallOrder[0]).toBeLessThan(
      mocks.invoke.mock.invocationCallOrder[0]
    );
    await clickText(en.purchasedMenus.receipt);
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
  });
  it("missing receipt closes the tab and reports a toast; transport failure also closes", async () => {
    if (rows[0].saved_menus) rows[0].saved_menus.status = "saved";
    await render();
    expect(mocks.invoke).not.toHaveBeenCalled();
    await clickText(en.purchasedMenus.receipt);
    expect(vi.mocked(window.open).mock.results[0].value?.close).toHaveBeenCalledOnce();
    expect(mocks.error).toHaveBeenCalledWith(en.purchasedMenus.receiptFailed);
    mocks.invoke.mockResolvedValue({ data: null, error: new Error("network") });
    await clickText(en.purchasedMenus.receipt);
    expect(mocks.error).toHaveBeenCalledWith(en.purchasedMenus.receiptFailed);
  });
  it("pending receipt is busy and a blocked tab never fetches", async () => {
    if (rows[0].saved_menus) rows[0].saved_menus.status = "saved";
    await render();
    vi.mocked(window.open).mockReturnValueOnce(null);
    await clickText(en.purchasedMenus.receipt);
    expect(mocks.invoke).not.toHaveBeenCalled();
    let resolve: ((value: unknown) => void) | undefined;
    mocks.invoke.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      })
    );
    await clickText(en.purchasedMenus.receipt);
    const button = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent === en.purchasedMenus.receipt
    );
    expect(button?.disabled).toBe(true);
    await act(async () => resolve?.({ data: { receipt_url: null }, error: null }));
    expect(button?.disabled).toBe(false);
  });
  it("confirmed paid soft deletion moves the row without reload and invalidates library", async () => {
    if (rows[0].saved_menus) rows[0].saved_menus.status = "saved";
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await render();
    const trash = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${en.library.deleteMenu}"]`
    );
    expect(trash).not.toBeNull();
    await act(async () => trash?.click());
    await clickText(en.library.deleteMenu);
    expect(
      client.getQueryData<PurchasedMenu[]>(["purchased-menus", "owner"])?.[0].saved_menus?.status
    ).toBe("deleted");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["menu-library", "owner"] });
    expect(mocks.usage).toHaveBeenCalledOnce();
  });
  it("permanent-delete confirmation preserves detached receipt and removes all menu actions", async () => {
    mocks.invoke.mockImplementation(async (name: string) => {
      if (name === "delete-menu-permanently") {
        rows[0].menu_id = null;
        rows[0].saved_menus = null;
        return { data: { state: "deleted" }, error: null };
      }
      return { data: { receipt_url: null }, error: null };
    });
    await render();
    await clickText(en.purchasedMenus.deletePermanently);
    await clickText(en.purchasedMenus.deletePermanently);
    expect(mocks.invoke).toHaveBeenCalledWith("delete-menu-permanently", {
      body: { menuId: "menu" },
    });
    expect(client.getQueryData<PurchasedMenu[]>(["purchased-menus", "owner"])?.[0]).toMatchObject({
      menu_id: null,
      saved_menus: null,
      menu_title_snapshot: "Frost on Bough",
    });
    expect(restoreButton()).toBeUndefined();
  });
  it("loads paid owner receipts with one joined query", async () => {
    await render();
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith("payments");
    expect(select).toHaveBeenCalledWith(PURCHASED_MENU_SELECT);
    expect(filters).toHaveBeenCalledWith("user_id", "owner");
    expect(filters).toHaveBeenCalledWith("kind", "menu_pass");
    expect(filters).toHaveBeenCalledWith("status", [
      "paid",
      "refunded",
      "partially_refunded",
      "disputed",
    ]);
  });
  it("failed permanent deletion retains the menu and purchase, without usage changes", async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new Error("network") });
    await render();
    await clickText(en.purchasedMenus.deletePermanently);
    await clickText(en.purchasedMenus.deletePermanently);
    expect(client.getQueryData<PurchasedMenu[]>(["purchased-menus", "owner"])?.[0]).toMatchObject({
      menu_id: "menu",
      saved_menus: { status: "deleted" },
    });
    expect(mocks.error).toHaveBeenCalledWith(en.purchasedMenus.permanentDeleteFailed);
    expect(mocks.usage).not.toHaveBeenCalled();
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
  const refundText = () => container.querySelector('[data-testid="menu-pass-refund"]')?.textContent;
  it("shows the backend Menu Pass refund result without a refund button", async () => {
    await render();
    expect(refundText()).toBe(en.purchasedMenus.refundEligible);
    expect(
      Array.from(container.querySelectorAll("button")).some((b) =>
        /refund/i.test(b.textContent ?? "")
      )
    ).toBe(false);
  });
  for (const reason of ["exported_since_purchase", "outside_30_days"] as const)
    it(`shows the not-eligible reason for ${reason}, including for a deleted menu`, async () => {
      mocks.refund.mockResolvedValue({
        data: refundResult({
          eligible: false,
          reason,
          exportedSincePurchase: reason !== "outside_30_days",
        }),
        error: null,
      });
      await render();
      expect(refundText()).toBe(en.purchasedMenus.refundReasons[reason]);
    });
  it("a failed or malformed backend result never shows a menu as eligible", async () => {
    mocks.refund.mockResolvedValue({
      data: { menuPasses: [{ purchaseId: "receipt" }] },
      error: null,
    });
    await render();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });
    expect(refundText()).toBe(en.purchasedMenus.refundReasons.unavailable);
  });
  const sectionHeadings = () =>
    Array.from(container.querySelectorAll("h2,h3")).map((node) => node.textContent);
  const refundedRows = () =>
    Array.from(container.querySelectorAll('[data-testid="refunded-purchase"]'));
  for (const language of ["en", "zh"] as const) {
    it(`${language}: deletion deadline replaces the locale placeholder`, async () => {
      mocks.language = language;
      await render();
      expect(container.textContent).not.toMatch(/\{\{?date\}\}?/);
      expect(container.textContent).toContain(
        language === "zh" ? "永久删除日期：" : "Permanently deleted on "
      );
    });
    it(`${language}: empty purchased sections are neutral, not alerts/notices`, async () => {
      mocks.language = language;
      rows = [];
      await render();
      expect(container.querySelectorAll("[data-empty-state]")).toHaveLength(2);
      expect(
        container.querySelector('[data-notification], [role="alert"], [role="status"]')
      ).toBeNull();
    });
    it(`${language}: stored refund amount/date are shown without changing the purchase date`, async () => {
      mocks.language = language;
      rows = [
        {
          ...receipt,
          status: "refunded",
          refunded_amount_cents: 149,
          refunded_at: "2026-11-02T05:00:00Z",
        },
      ];
      await render();
      expect(container.querySelector('[data-testid="refunded-amount"]')?.textContent).toContain(
        language === "en" ? "$1.49" : "US$1.49"
      );
      expect(container.querySelector('[data-testid="refunded-date"]')?.textContent).toBe(
        language === "en" ? "Refunded on November 2, 2026" : "退款日期：2026年11月2日"
      );
      expect(refundedRows()[0].textContent).toContain(
        language === "en" ? "October 1, 2026" : "2026年10月1日"
      );
    });
    it(`${language}: historical missing facts do not show a zero/full refund or a false date`, async () => {
      mocks.language = language;
      rows = [{ ...receipt, status: "refunded", refunded_amount_cents: null, refunded_at: null }];
      await render();
      expect(container.querySelector('[data-testid="refunded-amount"]')).toBeNull();
      expect(container.querySelector('[data-testid="refunded-date"]')).toBeNull();
    });
  }
  for (const language of ["en", "zh"] as const)
    it(`${language}: no Menu Pass refunds card and no generic refund sentence (link, email, cancel)`, async () => {
      mocks.language = language;
      const copy = language === "zh" ? zh : en;
      rows = [{ ...receipt, saved_menus: { ...receipt.saved_menus!, status: "saved" } }];
      await render();
      expect(sectionHeadings()).not.toContain("Menu Pass refunds");
      expect("refundTitle" in copy.purchasedMenus).toBe(false);
      expect(container.querySelectorAll('a[href="/legal/refund"]')).toHaveLength(0);
      expect(container.querySelectorAll('a[href^="mailto:"]')).toHaveLength(0);
      expect(container.textContent).not.toContain("info@eatae.xyz");
      expect(container.textContent).not.toContain(copy.cancellation.viewRefundPolicy);
      const refundTexts = Array.from(container.querySelectorAll("p"))
        .map((node) => node.textContent ?? "")
        .filter((text) => /refund|退款/i.test(text));
      expect(refundTexts.length).toBeGreaterThan(0);
      for (const text of refundTexts) {
        expect(text).not.toMatch(/cancel/i);
        expect(text).not.toContain("取消");
      }
      // The per-menu status line stays.
      expect(refundText()).toBe(copy.purchasedMenus.refundEligible);
    });
  it("hides the Refunded purchases section when there are none", async () => {
    await render();
    expect(sectionHeadings()).not.toContain(en.purchasedMenus.refundedTitle);
    expect(refundedRows()).toHaveLength(0);
  });
  it("lists a refunded purchase with its snapshot title, date, status, receipt and View Menu for an existing menu", async () => {
    rows = [
      {
        ...receipt,
        status: "refunded",
        menu_title_snapshot: "Frost and Hearth",
        saved_menus: { ...receipt.saved_menus!, menu_name: "Renamed", status: "saved" },
      },
    ];
    await render();
    expect(sectionHeadings()).toContain(en.purchasedMenus.activeTitle);
    const [row] = refundedRows();
    expect(row.textContent).toContain("Frost and Hearth");
    expect(row.textContent).toContain("October 1, 2026");
    expect(row.textContent).toContain("Refunded, access ended");
    expect(row.querySelector('a[href="/menu/menu"]')?.textContent).toContain("View menu");
    expect(row.textContent).toContain(en.purchasedMenus.receipt);
    // Listed in the merged Purchase records card, so the empty state is not shown.
    expect(container.textContent).not.toContain(en.purchasedMenus.activeEmpty);
    expect(row.querySelector('[data-testid="menu-pass-refund"]')).toBeNull();
  });
  it("keeps a refunded purchase whose menu was deleted, without a View Menu button", async () => {
    rows = [{ ...receipt, status: "refunded", menu_id: null, saved_menus: null }];
    await render();
    const [row] = refundedRows();
    expect(row.textContent).toContain("Frost on Bough");
    expect(row.querySelector('a[href^="/menu/"]')).toBeNull();
  });
  it("shows Disputed for a disputed purchase", async () => {
    rows = [{ ...receipt, status: "disputed" }];
    await render();
    expect(refundedRows()[0].textContent).toContain("Disputed");
  });
  it("shows the refunded section in Chinese", async () => {
    mocks.language = "zh";
    rows = [{ ...receipt, status: "refunded" }];
    await render();
    // Copy comes from the mocked bundle; the Chinese bundle must carry the same keys.
    const zh = (await import("@/i18n/locales/zh.json")).default;
    expect(zh.purchasedMenus.refundedTitle).toBe("已退款的购买");
    expect(zh.purchasedMenus.refundedStatus).toBe("已退款，访问权限已终止");
    expect(zh.purchasedMenus.disputedStatus).toBe("争议中");
    expect(refundedRows()[0].textContent).toContain("2026年10月1日");
  });
});
