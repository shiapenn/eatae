// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminEn from "@/i18n/admin/en.json";
import adminZh from "@/i18n/admin/zh.json";

const authState = vi.hoisted(() => ({
  user: null as { id: string; email: string } | null,
  loading: false,
}));

const rpcMock = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: authState.user,
    session: authState.user ? { user: authState.user } : null,
    loading: authState.loading,
  }),
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("@/integrations/supabase/client", () => {
  const emptyResult = { data: [], error: null, count: 0 };
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, key) =>
      key === "then"
        ? (resolve: (v: unknown) => void) => Promise.resolve(emptyResult).then(resolve)
        : chain,
    apply: () => chain,
  });
  return {
    supabase: new Proxy(
      {
        rpc: (...args: unknown[]) => rpcMock(...args),
        auth: {
          getSession: async () => ({
            data: { session: authState.user ? { user: authState.user } : null },
            error: null,
          }),
          getUser: async () => ({ data: { user: authState.user }, error: null }),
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

async function waitForCondition(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}

describe("P4 route wiring, AdminLayout sidebar link, and RPC-unavailable states", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    authState.user = { id: "admin-1", email: "admin@eatae.test" };
    authState.loading = false;
    rpcMock.mockReset();
    localStorage.clear();
    localStorage.setItem("siteLang", "en");
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
  });

  it("lazily imports FeedbackQuality in src/App.tsx and protects /admin/toolkits/feedback-quality with AdminAuthGuard", () => {
    const src = readFileSync("src/App.tsx", "utf8");
    expect(src).toMatch(
      /lazy\(\s*\(\)\s*=>\s*import\(["']\.\/pages\/admin\/toolkits\/FeedbackQuality["']\)/
    );
    expect(src).toMatch(
      /path="\/admin\/toolkits\/feedback-quality"[\s\S]{0,220}<AdminAuthGuard>[\s\S]{0,120}<FeedbackQuality/
    );
  });

  it("renders FeedbackQuality at /admin/toolkits/feedback-quality for an admin and redirects non-admins", async () => {
    const { default: App } = await import("@/App");

    // 1. Admin user -> has_role returns true, analytics RPC returns 1 row
    rpcMock.mockImplementation((fn: string) => {
      if (fn === "has_role") return Promise.resolve({ data: true, error: null });
      if (fn === "admin_feedback_quality_summary") {
        return Promise.resolve({
          data: [
            {
              locale: "en",
              currency: "USD",
              model: "google/gemini-2.5-flash",
              generator_version: "phase3",
              settings_version: "s:1",
              option_policy_version: "1",
              total_feedback: 4,
              thumbs_up: 3,
              thumbs_down: 1,
              avg_latency_ms: 900,
              failure_reasons: {},
            },
          ],
          error: null,
        });
      }
      return Promise.resolve({ data: [], error: null });
    });

    window.history.pushState({}, "", "/admin/toolkits/feedback-quality");
    const rootAdmin = createRoot(container);
    try {
      await act(async () => {
        rootAdmin.render(<App />);
      });
      await waitForCondition(() =>
        (container.textContent ?? "").includes("google/gemini-2.5-flash")
      );

      expect(container.textContent).toContain("google/gemini-2.5-flash");
      expect(window.location.pathname).toBe("/admin/toolkits/feedback-quality");
    } finally {
      await act(async () => {
        rootAdmin.unmount();
      });
    }

    // 2. Non-admin user -> has_role returns false -> redirected to "/"
    rpcMock.mockReset();
    rpcMock.mockImplementation((fn: string) => {
      if (fn === "has_role") return Promise.resolve({ data: false, error: null });
      return Promise.resolve({ data: [], error: null });
    });

    window.history.pushState({}, "", "/admin/toolkits/feedback-quality");
    const rootNonAdmin = createRoot(container);
    try {
      await act(async () => {
        rootNonAdmin.render(<App />);
      });
      await waitForCondition(() => window.location.pathname === "/");

      expect(window.location.pathname).toBe("/");
      expect(container.textContent).not.toContain("Feedback quality analytics RPC");
    } finally {
      await act(async () => {
        rootNonAdmin.unmount();
      });
    }
  });

  it("renders the Feedback Quality sidebar link in AdminLayout with translated EN and ZH labels", async () => {
    const { LanguageProvider } = await import("@/i18n/LanguageContext");
    const { AdminLayout } = await import("@/components/admin/AdminLayout");

    // EN check
    localStorage.setItem("siteLang", "en");
    const rootEn = createRoot(container);
    const expectedEn = (adminEn as Record<string, unknown>).feedbackQualityToolkit;
    try {
      await act(async () => {
        rootEn.render(
          <LanguageProvider>
            <MemoryRouter initialEntries={["/admin/toolkits/feedback-quality"]}>
              <AdminLayout title="Test">
                <div>body</div>
              </AdminLayout>
            </MemoryRouter>
          </LanguageProvider>
        );
      });
      await waitForCondition(
        () => container.querySelector('a[href="/admin/toolkits/feedback-quality"]') !== null
      );

      const enLink = container.querySelector('a[href="/admin/toolkits/feedback-quality"]');
      expect(enLink).not.toBeNull();
      expect(typeof expectedEn).toBe("string");
      expect(enLink?.textContent).toContain(String(expectedEn));
    } finally {
      await act(async () => {
        rootEn.unmount();
      });
    }

    // ZH check
    localStorage.setItem("siteLang", "zh");
    const rootZh = createRoot(container);
    const expectedZh = (adminZh as Record<string, unknown>).feedbackQualityToolkit;
    try {
      await act(async () => {
        rootZh.render(
          <LanguageProvider>
            <MemoryRouter initialEntries={["/admin/toolkits/feedback-quality"]}>
              <AdminLayout title="测试">
                <div>body</div>
              </AdminLayout>
            </MemoryRouter>
          </LanguageProvider>
        );
      });
      await waitForCondition(() =>
        (
          container.querySelector('a[href="/admin/toolkits/feedback-quality"]')?.textContent ?? ""
        ).includes(String(expectedZh))
      );

      const zhLink = container.querySelector('a[href="/admin/toolkits/feedback-quality"]');
      expect(zhLink).not.toBeNull();
      expect(typeof expectedZh).toBe("string");
      expect(zhLink?.textContent).toContain(String(expectedZh));
      expect(expectedZh).not.toBe(expectedEn);
    } finally {
      await act(async () => {
        rootZh.unmount();
      });
    }
  });

  it("handles missing-function (404 / PGRST202), permission (42501), and data states without retry storm", async () => {
    const { LanguageProvider } = await import("@/i18n/LanguageContext");
    const { default: FeedbackQualityToolkit } =
      await import("@/pages/admin/toolkits/FeedbackQuality");

    // Use production-like QueryClient with default retry: 2 to prove hook overrides retry: false
    const makeClient = () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 2, retryDelay: 5 },
        },
      });

    // Case 1: HTTP 404 missing function (pre-migration 0061)
    rpcMock.mockResolvedValue({
      data: null,
      error: { status: 404, message: "Not Found" },
    });

    const root404 = createRoot(container);
    try {
      await act(async () => {
        root404.render(
          <QueryClientProvider client={makeClient()}>
            <LanguageProvider>
              <MemoryRouter>
                <FeedbackQualityToolkit />
              </MemoryRouter>
            </LanguageProvider>
          </QueryClientProvider>
        );
      });
      await waitForCondition(() => (container.textContent ?? "").includes("not yet deployed"));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
      });

      const summaryCalls404 = rpcMock.mock.calls.filter(
        ([fn]) => fn === "admin_feedback_quality_summary"
      );
      expect(summaryCalls404).toHaveLength(1);
      expect(container.textContent).toContain("not yet deployed");
      expect(container.textContent).not.toContain("Not Found");
    } finally {
      await act(async () => {
        root404.unmount();
      });
    }

    // Case 2: 42501 permission denied
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "admin_required" },
    });

    const root42501 = createRoot(container);
    try {
      await act(async () => {
        root42501.render(
          <QueryClientProvider client={makeClient()}>
            <LanguageProvider>
              <MemoryRouter>
                <FeedbackQualityToolkit />
              </MemoryRouter>
            </LanguageProvider>
          </QueryClientProvider>
        );
      });
      await waitForCondition(() =>
        (container.textContent ?? "").includes(adminEn.refundCheckUnauthorized)
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
      });

      const summaryCalls42501 = rpcMock.mock.calls.filter(
        ([fn]) => fn === "admin_feedback_quality_summary"
      );
      expect(summaryCalls42501).toHaveLength(1);
      expect(container.textContent).toContain(adminEn.refundCheckUnauthorized);
      expect(container.textContent).not.toContain("admin_required");
    } finally {
      await act(async () => {
        root42501.unmount();
      });
    }

    // Case 3: Data renders table
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: [
        {
          locale: "en",
          currency: "USD",
          model: "google/gemini-2.5-flash",
          generator_version: "phase3",
          settings_version: "s:2",
          option_policy_version: "5",
          total_feedback: 8,
          thumbs_up: 6,
          thumbs_down: 2,
          avg_latency_ms: 1100,
          failure_reasons: { budget_alignment: 2 },
        },
      ],
      error: null,
    });

    const rootData = createRoot(container);
    try {
      await act(async () => {
        rootData.render(
          <QueryClientProvider client={makeClient()}>
            <LanguageProvider>
              <MemoryRouter>
                <FeedbackQualityToolkit />
              </MemoryRouter>
            </LanguageProvider>
          </QueryClientProvider>
        );
      });
      await waitForCondition(() => container.querySelector("table") !== null);

      expect(container.querySelector("table")).not.toBeNull();
      expect(container.textContent).toContain("google/gemini-2.5-flash");
    } finally {
      await act(async () => {
        rootData.unmount();
      });
    }
  });
});
