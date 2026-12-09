// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminEn from "@/i18n/admin/en.json";
import adminZh from "@/i18n/admin/zh.json";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

const rpcMock = vi.fn();
const fromMock = vi.fn();
let currentLanguage: "en" | "zh" = "en";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

vi.mock("@/hooks/useAdminLanguage", () => ({
  useAdminLanguage: () => (currentLanguage === "zh" ? adminZh : adminEn),
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: currentLanguage,
    t: currentLanguage === "zh" ? zh : en,
  }),
}));

vi.mock("@/components/admin/AdminLayout", () => ({
  AdminLayout: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

import FeedbackQualityToolkit from "@/pages/admin/toolkits/FeedbackQuality";
import {
  filterFeedbackQualityRows,
  isAnalyticsUnavailableError,
  parseFeedbackQualityRows,
  summarizeFeedbackQuality,
} from "@/pages/admin/toolkits/useFeedbackQuality";

describe("FeedbackQualityToolkit (P4)", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    currentLanguage = "en";
    container = document.createElement("div");
    document.body.appendChild(container);
    rpcMock.mockReset();
    fromMock.mockReset();
  });

  afterEach(() => {
    container.remove();
  });

  async function renderToolkit() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <FeedbackQualityToolkit />
          </MemoryRouter>
        </QueryClientProvider>
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return root;
  }

  it("calls admin_feedback_quality_summary RPC with default window, renders aggregated rows, and never queries raw tables directly", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          locale: "en",
          currency: "USD",
          model: "google/gemini-2.5-flash",
          generator_version: "phase3",
          settings_version: "ai.model:1",
          option_policy_version: "4",
          total_feedback: 10,
          thumbs_up: 7,
          thumbs_down: 3,
          avg_latency_ms: 1450.5,
          failure_reasons: { budget_alignment: 2, ingredient_authenticity: 1 },
        },
        {
          locale: "zh",
          currency: "CNY",
          model: "unknown",
          generator_version: "unknown",
          settings_version: "unknown",
          option_policy_version: "unknown",
          total_feedback: 2,
          thumbs_up: 2,
          thumbs_down: 0,
          avg_latency_ms: null,
          failure_reasons: {},
        },
      ],
      error: null,
    });

    const root = await renderToolkit();

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("admin_feedback_quality_summary", { p_days: 90 });
    expect(fromMock).not.toHaveBeenCalled();

    const text = container.textContent ?? "";
    expect(text).toContain("google/gemini-2.5-flash");
    expect(text).toContain("phase3");
    expect(text).toContain("ai.model:1");
    expect(text).toContain("1451 ms");
    expect(text).toContain(adminEn.feedbackReasons.budget_alignment);
    expect(text).toContain(adminEn.feedbackReasons.ingredient_authenticity);
    // Human-gated read-only notice
    expect(text.toLowerCase()).toContain("read-only");

    await act(async () => {
      root.unmount();
    });
  });

  it("renders ZH localized copy when language is zh", async () => {
    currentLanguage = "zh";
    rpcMock.mockResolvedValueOnce({ data: [], error: null });

    const root = await renderToolkit();

    const text = container.textContent ?? "";
    expect(text).toContain("反馈质量分析");
    expect(text).toContain("只读");
    expect(text).toContain(zh.emptyStates.noFeedback);

    await act(async () => {
      root.unmount();
    });
  });

  it("renders unauthorized error notification on 42501", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "admin_required" },
    });

    const root = await renderToolkit();

    expect(container.textContent).toContain(adminEn.refundCheckUnauthorized);

    await act(async () => {
      root.unmount();
    });
  });

  it("handles pre-migration missing RPC gracefully without crashing", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "PGRST202",
        message: "Could not find the function public.admin_feedback_quality_summary",
      },
    });

    const root = await renderToolkit();

    expect(container.textContent).toContain("not yet deployed");

    await act(async () => {
      root.unmount();
    });
  });

  it("parses, filters, and summarizes rows cleanly while ignoring unexpected fields", () => {
    const parsed = parseFeedbackQualityRows([
      {
        locale: "en",
        currency: "USD",
        model: "google/gemini-2.5-flash",
        generator_version: "phase3",
        settings_version: "s:1",
        option_policy_version: "2",
        total_feedback: "5",
        thumbs_up: 4,
        thumbs_down: 1,
        avg_latency_ms: "1200.4",
        failure_reasons: { budget_alignment: 1, bad_value: "not-a-number" },
        other_text: "SHOULD_BE_DROPPED",
        user_id: "SHOULD_BE_DROPPED",
      },
      null,
      "invalid",
    ]);

    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      locale: "en",
      currency: "USD",
      model: "google/gemini-2.5-flash",
      generator_version: "phase3",
      settings_version: "s:1",
      option_policy_version: "2",
      total_feedback: 5,
      thumbs_up: 4,
      thumbs_down: 1,
      avg_latency_ms: 1200.4,
      failure_reasons: { budget_alignment: 1 },
    });
    expect(JSON.stringify(parsed)).not.toContain("SHOULD_BE_DROPPED");

    const filtered = filterFeedbackQualityRows(parsed, { locale: "zh", model: "all" });
    expect(filtered).toHaveLength(0);

    const summary = summarizeFeedbackQuality(parsed);
    expect(summary).toEqual({
      totalFeedback: 5,
      thumbsUp: 4,
      thumbsDown: 1,
      approvalRatePct: 80,
      avgLatencyMs: 1200.4,
    });

    expect(isAnalyticsUnavailableError({ code: "PGRST202" })).toBe(true);
    expect(isAnalyticsUnavailableError({ code: "42883" })).toBe(true);
    expect(isAnalyticsUnavailableError({ code: "42501" })).toBe(false);
  });
});
