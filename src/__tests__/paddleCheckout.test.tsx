// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildPaddleReturnUrl,
  isValidPaddleTransactionId,
  loadPaddleSdk,
  resetPaddleSdkLoaderForTests,
  type PaddleCheckoutEvent,
} from "@/lib/paddleSdk";

const FAKE_CLIENT_TOKEN = "test_fake_client_token_for_unit_test";

vi.mock("@/config/paddle", () => ({
  PADDLE_CLIENT_ENV: "sandbox",
  PADDLE_CLIENT_TOKEN: "test_fake_client_token_for_unit_test",
  PADDLE_CHECKOUT_PATH: "/checkout/paddle",
  PADDLE_JS_SCRIPT_URL: "https://cdn.paddle.com/paddle/v2/paddle.js",
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: "en",
    t: {
      common: { loading: "Loading...", retry: "Retry", close: "Close" },
      messages: { somethingWentWrong: "Something went wrong" },
      pricing: {
        merchantOfRecord:
          "Orders and tax invoices are processed by our Merchant of Record, Paddle.com.",
      },
    },
  }),
}));

import PaddleCheckout from "@/pages/PaddleCheckout";

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="location">{`${loc.pathname}${loc.search}`}</div>;
}

describe("PaddleCheckout (P3-WP03)", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    delete window.Paddle;
    resetPaddleSdkLoaderForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.Paddle;
    resetPaddleSdkLoaderForTests();
  });

  it("validates _ptxn format and builds return URL with session_id (and optional payment_id)", () => {
    expect(isValidPaddleTransactionId("txn_01sandbox123")).toBe(true);
    expect(isValidPaddleTransactionId("cs_test_123")).toBe(false);
    expect(isValidPaddleTransactionId("")).toBe(false);
    expect(isValidPaddleTransactionId(null)).toBe(false);
    expect(buildPaddleReturnUrl("txn_01abc")).toBe("/checkout/return?session_id=txn_01abc");
    expect(buildPaddleReturnUrl("txn_01abc", "pay-uuid-1")).toBe(
      "/checkout/return?session_id=txn_01abc&payment_id=pay-uuid-1"
    );
  });

  it("loadPaddleSdk injects one script tag and deduplicates concurrent calls", async () => {
    const p1 = loadPaddleSdk();
    const p2 = loadPaddleSdk();

    const scripts = document.head.querySelectorAll(
      'script[src="https://cdn.paddle.com/paddle/v2/paddle.js"]'
    );
    expect(scripts.length).toBe(1);

    const mockPaddle = {
      Environment: { set: vi.fn() },
      Initialize: vi.fn(),
      Checkout: { open: vi.fn() },
    };
    window.Paddle = mockPaddle;
    scripts[0].dispatchEvent(new Event("load"));

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(mockPaddle);
    expect(r2).toBe(mockPaddle);
  });

  it("auto-open path: does not call Checkout.open when checkout.loaded fires within 1500ms, and navigates to /checkout/return on checkout.completed", async () => {
    vi.useFakeTimers();
    let capturedCallback: ((event: PaddleCheckoutEvent) => void) | undefined;
    const setEnv = vi.fn();
    const initMock = vi.fn(
      (opts: { token: string; eventCallback?: (e: PaddleCheckoutEvent) => void }) => {
        capturedCallback = opts.eventCallback;
      }
    );
    const openMock = vi.fn();
    window.Paddle = {
      Environment: { set: setEnv },
      Initialize: initMock,
      Checkout: { open: openMock },
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/checkout/paddle?_ptxn=txn_01unit123"]}>
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/checkout/return" element={<LocationEcho />} />
            <Route path="/pricing" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      );
    });

    expect(setEnv).toHaveBeenCalledWith("sandbox");
    expect(initMock).toHaveBeenCalledTimes(1);
    const initArg = initMock.mock.calls[0][0] as Record<string, unknown>;
    expect(initArg.token).toBe(FAKE_CLIENT_TOKEN);
    expect(initArg.checkout).toBeUndefined();
    expect(openMock).not.toHaveBeenCalled();

    await act(async () => {
      capturedCallback?.({ name: "checkout.loaded" });
      vi.advanceTimersByTime(3000);
    });
    expect(openMock).not.toHaveBeenCalled();

    await act(async () => {
      capturedCallback?.({ name: "checkout.completed", data: { transaction_id: "txn_01unit123" } });
    });

    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/checkout/return?session_id=txn_01unit123"
    );

    await act(async () => {
      root.unmount();
    });
  });

  it("fallback path: calls Checkout.open once after 1500ms if checkout.loaded never fires, and Initialize is called only once across remounts", async () => {
    vi.useFakeTimers();
    const setEnv = vi.fn();
    const initMock = vi.fn();
    const openMock = vi.fn();
    window.Paddle = {
      Environment: { set: setEnv },
      Initialize: initMock,
      Checkout: { open: openMock },
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/checkout/paddle?_ptxn=txn_01fallback123"]}>
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/pricing" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      );
    });

    expect(initMock).toHaveBeenCalledTimes(1);
    expect(openMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1499);
    });
    expect(openMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith({ transactionId: "txn_01fallback123" });

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(openMock).toHaveBeenCalledTimes(1);

    // Remount on same page load: Initialize must NOT be called a second time
    await act(async () => {
      root.unmount();
    });
    const root2 = createRoot(container);
    await act(async () => {
      root2.render(
        <MemoryRouter initialEntries={["/checkout/paddle?_ptxn=txn_01fallback456"]}>
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/pricing" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      );
    });
    expect(initMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      root2.unmount();
    });
  });

  it("navigates to /pricing when checkout.closed fires without completion", async () => {
    let capturedCallback: ((event: PaddleCheckoutEvent) => void) | undefined;
    window.Paddle = {
      Environment: { set: vi.fn() },
      Initialize: vi.fn((opts) => {
        capturedCallback = opts.eventCallback;
      }),
      Checkout: { open: vi.fn() },
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/checkout/paddle?_ptxn=txn_01closed123"]}>
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/pricing" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      );
    });

    await act(async () => {
      capturedCallback?.({ name: "checkout.closed" });
    });

    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe("/pricing");

    await act(async () => {
      root.unmount();
    });
  });

  it("renders error state and does not open Paddle when _ptxn is missing or invalid", async () => {
    const openMock = vi.fn();
    window.Paddle = {
      Environment: { set: vi.fn() },
      Initialize: vi.fn(),
      Checkout: { open: openMock },
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/checkout/paddle?_ptxn=invalid_id"]}>
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/pricing" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      );
    });

    expect(openMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Something went wrong");

    await act(async () => {
      root.unmount();
    });
  });

  it("handles Paddle checkout.error by showing friendly in-app error and logging sanitized code without PII", async () => {
    let capturedCallback: ((event: PaddleCheckoutEvent) => void) | undefined;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    window.Paddle = {
      Environment: { set: vi.fn() },
      Initialize: vi.fn((opts) => {
        capturedCallback = opts.eventCallback;
      }),
      Checkout: { open: vi.fn() },
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/checkout/paddle?_ptxn=txn_01err123"]}>
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/pricing" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      );
    });

    await act(async () => {
      capturedCallback?.({
        name: "checkout.error",
        code: "transaction_not_ready",
        detail: "buyer@secret.example should never be logged",
      });
    });

    expect(container.textContent).toContain("Something went wrong");
    expect(errorSpy).toHaveBeenCalledWith("[paddle-checkout] checkout_error", {
      code: "transaction_not_ready",
    });
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("buyer@secret.example");

    errorSpy.mockRestore();
    await act(async () => {
      root.unmount();
    });
  });

  it("F1b(1): error Close button returns to /account/billing for purpose=update_payment_method and /pricing otherwise", async () => {
    window.Paddle = {
      Environment: { set: vi.fn() },
      Initialize: vi.fn(),
      Checkout: { open: vi.fn() },
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    // 1. Update payment method flow -> Close navigates to /account/billing
    await act(async () => {
      root.render(
        <MemoryRouter
          initialEntries={["/checkout/paddle?_ptxn=invalid_id&purpose=update_payment_method"]}
        >
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/account/billing" element={<LocationEcho />} />
            <Route path="/pricing" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      );
    });

    const closeBtnUpdate = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Close"
    );
    expect(closeBtnUpdate).toBeTruthy();
    await act(async () => {
      closeBtnUpdate!.click();
    });
    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/account/billing"
    );

    // 2. Normal checkout flow -> Close navigates to /pricing
    await act(async () => {
      root.unmount();
    });
    const root2 = createRoot(container);
    await act(async () => {
      root2.render(
        <MemoryRouter initialEntries={["/checkout/paddle?_ptxn=invalid_id"]}>
          <Routes>
            <Route path="/checkout/paddle" element={<PaddleCheckout />} />
            <Route path="/account/billing" element={<LocationEcho />} />
            <Route path="/pricing" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      );
    });

    const closeBtnNormal = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Close"
    );
    expect(closeBtnNormal).toBeTruthy();
    await act(async () => {
      closeBtnNormal!.click();
    });
    expect(container.querySelector('[data-testid="location"]')?.textContent).toBe("/pricing");

    await act(async () => {
      root2.unmount();
    });
  });
});
