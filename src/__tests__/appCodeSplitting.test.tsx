// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const billingLoader = vi.hoisted(() => ({
  mode: "resolve" as "resolve" | "pending" | "reject",
}));

vi.mock("@/pages/AccountBilling", () => {
  if (billingLoader.mode === "reject") {
    throw new Error("ChunkLoadError: Loading chunk AccountBilling failed");
  }
  return {
    default: () => <div data-testid="billing-loaded">Billing Loaded</div>,
  };
});

vi.mock("@/integrations/supabase/client", () => {
  const result = { data: [], error: null, count: 0 };
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, key) =>
      key === "then"
        ? (resolve: (v: unknown) => void) => Promise.resolve(result).then(resolve)
        : chain,
    apply: () => chain,
  });
  return {
    supabase: new Proxy(
      {
        auth: {
          getSession: async () => ({ data: { session: null }, error: null }),
          getUser: async () => ({ data: { user: null }, error: null }),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
          signOut: async () => ({ error: null }),
        },
        channel: () => chain,
        removeChannel: () => {},
      },
      { get: (t, k: string) => (k in t ? t[k as keyof typeof t] : chain) }
    ),
  };
});

describe("App route-level code splitting and chunk-load error boundary", () => {
  beforeEach(() => {
    billingLoader.mode = "resolve";
    localStorage.clear();
    localStorage.setItem("siteLang", "en");
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    document.body.innerHTML = "";
  });

  it("lazily imports all 6 admin toolkits, AccountBilling, and MenuView with Suspense", () => {
    const src = readFileSync("src/App.tsx", "utf8");
    expect(src).toContain("Suspense");
    const lazyTargets = [
      "./pages/AccountBilling",
      "./pages/MenuView",
      "./pages/admin/toolkits/MenuDishReview",
      "./pages/admin/toolkits/MenuFeedbackReview",
      "./pages/admin/toolkits/Monetization",
      "./pages/admin/toolkits/Options",
      "./pages/admin/toolkits/Purchases",
      "./pages/admin/toolkits/Exports",
    ];
    for (const target of lazyTargets) {
      expect(src, `expected lazy import for ${target}`).toMatch(
        new RegExp(`lazy\\(\\s*\\(\\)\\s*=>\\s*import\\(["']${target.replace(/\./g, "\\.")}["']\\)`)
      );
    }
  });

  it("catches a lazy chunk-load failure in Sentry.ErrorBoundary instead of blanking the app", async () => {
    billingLoader.mode = "reject";
    vi.spyOn(console, "error").mockImplementation(() => {});

    window.history.pushState({}, "", "/account/billing");
    const { default: App } = await import("@/App");

    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);

    await act(async () => {
      root.render(<App />);
    });
    // Allow lazy import rejection + error boundary commit to settle
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });

    // App must NOT be blank — ErrorFallback renders an alert notification with a retry button
    expect(host.textContent?.trim().length).toBeGreaterThan(0);
    const retryButton = host.querySelector("button");
    expect(retryButton).not.toBeNull();
    expect(retryButton?.textContent).toMatch(/try again/i);

    await act(async () => {
      root.unmount();
    });
  });
});
