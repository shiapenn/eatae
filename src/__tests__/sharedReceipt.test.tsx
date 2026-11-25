// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import { ReceiptButton } from "@/components/ReceiptButton";
import { PurchaseReceiptLink } from "@/components/menu/PurchaseReceiptLink";
import { createReceiptCache, RECEIPT_CACHE_TTL_MS } from "@/lib/purchaseReceiptCache";
import { toast } from "sonner";
const state = vi.hoisted(() => ({ language: "en", invoke: vi.fn() }));
vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ t: state.language === "zh" ? zh : en }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: state.invoke } },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});
describe("one shared receipt control", () => {
  for (const language of ["en", "zh"])
    it(`URL receipt opens named new window (${language})`, async () => {
      state.language = language;
      const host = document.body.appendChild(document.createElement("div"));
      const root = createRoot(host);
      await act(async () =>
        root.render(
          createElement(ReceiptButton, { href: "https://pay.stripe.com/receipts/fixture" })
        )
      );
      const link = host.querySelector("a");
      expect(link?.getAttribute("target")).toBe("_blank");
      expect(link?.getAttribute("aria-label")).toContain(
        language === "zh" ? "在新窗口中打开" : "opens in a new window"
      );
      expect(link?.className).toContain("border-input");
      expect(link?.querySelector("svg")).not.toBeNull();
      await act(async () => root.unmount());
    });
  it("purchase receipt never fetches on load, opens before fetch and caches per mount", async () => {
    state.language = "en";
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    const events: string[] = [];
    vi.spyOn(window, "open").mockImplementation(() => {
      events.push("open");
      return tab as unknown as Window;
    });
    state.invoke.mockImplementation(async () => {
      events.push("fetch");
      return { data: { receipt_url: "https://pay.stripe.com/receipts/fixture" }, error: null };
    });
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(createElement(PurchaseReceiptLink, { purchaseId: "purchase-fixture" }))
    );
    expect(events).toEqual([]);
    await act(async () => host.querySelector("button")?.click());
    expect(events).toEqual(["open", "fetch"]);
    expect(tab.location.href).toBe("https://pay.stripe.com/receipts/fixture");
    await act(async () => host.querySelector("button")?.click());
    expect(events).toEqual(["open", "fetch", "open"]);
    await act(async () => root.unmount());
  });
  it("client receipt memory cache expires after 5 minutes for every provider", () => {
    let now = 1_000_000;
    const cache = createReceiptCache(RECEIPT_CACHE_TTL_MS, () => now);
    expect(RECEIPT_CACHE_TTL_MS).toBe(5 * 60 * 1000);
    cache.set("purchase-1", "https://paddle-invoice.example/pdf/1");
    expect(cache.get("purchase-1")).toBe("https://paddle-invoice.example/pdf/1");
    now += RECEIPT_CACHE_TTL_MS - 1;
    expect(cache.get("purchase-1")).toBe("https://paddle-invoice.example/pdf/1");
    now += 1;
    expect(cache.get("purchase-1")).toBeUndefined();
  });
  it("PW3: receipt failure toast includes Ref: reference from service error", async () => {
    state.language = "en";
    vi.mocked(toast.error).mockClear();
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    state.invoke.mockResolvedValue({
      data: { code: "paddle_invoice_not_found", reference: "ABCD1234EF" },
      error: { message: "non-2xx" },
    });
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(createElement(PurchaseReceiptLink, { purchaseId: "purchase-err" }))
    );
    await act(async () => host.querySelector("button")?.click());
    expect(tab.close).toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(`${en.purchasedMenus.receiptFailed} Ref: ABCD1234EF`);
    await act(async () => root.unmount());
  });
  it("PX1: Paddle S3 pre-signed attachment URL navigates the opened tab without closing it or toasting an error", async () => {
    state.language = "en";
    vi.mocked(toast.error).mockClear();
    const paddlePdfUrl =
      "https://s3.us-east-1.amazonaws.com/paddle-sandbox-invoice-service-pdfs/invoices/98765/550e8400-e29b-41d4-a716-446655440000/invoice_1_Eatae.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&response-content-disposition=attachment";
    const tab = { opener: {}, closed: false, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    state.invoke.mockResolvedValue({
      data: { receipt_url: paddlePdfUrl, version: "p3-wp02g-v2" },
      error: null,
    });
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(createElement(PurchaseReceiptLink, { purchaseId: "purchase-paddle-pdf" }))
    );
    await act(async () => host.querySelector("button")?.click());
    expect(tab.location.href).toBe(paddlePdfUrl);
    expect(tab.close).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });
});
