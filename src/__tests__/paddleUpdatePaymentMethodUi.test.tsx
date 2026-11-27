// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import PaddleCheckout from "@/pages/PaddleCheckout";

let capturedCallback: ((event: { name?: string }) => void) | null = null;

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: "en",
    t: en,
  }),
}));

vi.mock("@/lib/paddleSdk", async () => {
  const actual = await vi.importActual<typeof import("@/lib/paddleSdk")>("@/lib/paddleSdk");
  return {
    ...actual,
    loadPaddleSdk: vi.fn().mockResolvedValue({
      Initialize: vi.fn(),
      Checkout: { open: vi.fn() },
    }),
    ensurePaddleInitialized: vi.fn((_paddle, _opts, cb) => {
      capturedCallback = cb;
      return () => {
        capturedCallback = null;
      };
    }),
  };
});

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.pathname + loc.search}</div>;
}

describe("P3-WP07 PaddleCheckout purpose=update_payment_method", () => {
  it("navigates to /account/billing?payment_method_updated=1 on checkout.completed", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter
          initialEntries={[
            "/checkout/paddle?_ptxn=txn_01updatepm0000000000000000&purpose=update_payment_method",
          ]}
        >
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/account/billing" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      );
    });

    expect(capturedCallback).toBeTruthy();
    await act(async () => {
      capturedCallback!({ name: "checkout.completed" });
    });

    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe(
      "/account/billing?payment_method_updated=1"
    );

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
