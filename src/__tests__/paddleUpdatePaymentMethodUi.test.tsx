// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import PaddleCheckout from "@/pages/PaddleCheckout";

const hoisted = vi.hoisted(() => ({
  closeMock: vi.fn(),
  capturedCallback: null as ((event: { name?: string }) => void) | null,
}));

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
      Checkout: { open: vi.fn(), close: hoisted.closeMock },
    }),
    ensurePaddleInitialized: vi.fn((_paddle, _opts, cb) => {
      hoisted.capturedCallback = cb;
      return () => {
        hoisted.capturedCallback = null;
      };
    }),
  };
});

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.pathname + loc.search}</div>;
}

describe("P3-WP07 / F1d PaddleCheckout purpose=update_payment_method", () => {
  beforeEach(() => {
    hoisted.closeMock.mockReset();
    hoisted.capturedCallback = null;
  });

  it("closes overlay, navigates to /account/billing?payment_method_updated=1 on checkout.completed, and ignores resulting checkout.closed", async () => {
    // Simulate Paddle emitting checkout.closed synchronously inside Checkout.close()
    hoisted.closeMock.mockImplementation(() => {
      hoisted.capturedCallback?.({ name: "checkout.closed" });
    });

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
            <Route path="/pricing" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      );
    });

    expect(hoisted.capturedCallback).toBeTruthy();
    const cb = hoisted.capturedCallback!;
    await act(async () => {
      cb({ name: "checkout.completed" });
    });
    // Also fire an asynchronous checkout.closed afterwards to be certain it cannot redirect.
    await act(async () => {
      cb({ name: "checkout.closed" });
    });

    expect(hoisted.closeMock).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe(
      "/account/billing?payment_method_updated=1"
    );

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("does NOT call Checkout.close on checkout.completed for regular checkout", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/checkout/paddle?_ptxn=txn_01regular00000000000000000"]}>
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/checkout/return" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      );
    });

    expect(hoisted.capturedCallback).toBeTruthy();
    await act(async () => {
      hoisted.capturedCallback!({ name: "checkout.completed" });
    });

    expect(hoisted.closeMock).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="loc"]')?.textContent).toBe(
      "/checkout/return?session_id=txn_01regular00000000000000000"
    );

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
