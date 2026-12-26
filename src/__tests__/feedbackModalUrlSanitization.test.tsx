// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedbackModal } from "@/components/FeedbackModal";

const { invokeMock, getSessionMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  getSessionMock: vi.fn(),
}));

vi.mock("@/i18n/LanguageContext", async () => {
  const en = (await import("@/i18n/locales/en.json")).default;
  const { applyPlanCopy } = await import("@/i18n/planCopy");
  const t = applyPlanCopy(en, "en");
  return { useLanguage: () => ({ language: "en", t }) };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: getSessionMock,
    },
    functions: {
      invoke: invokeMock,
    },
  },
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  invokeMock.mockReset();
  getSessionMock.mockReset();
  getSessionMock.mockResolvedValue({ data: { session: { access_token: "test-token" } } });
  invokeMock.mockResolvedValue({ data: { success: true }, error: null });

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  container.remove();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("FeedbackModal URL sanitization & submit-feedback hardening guard", () => {
  it("submits only origin + pathname (omitting query string and hash) to submit-feedback", async () => {
    window.history.replaceState(
      {},
      "",
      "/checkout-return?_ptxn=txn_secret_123&session_id=cs_live_456&payment_id=pay_789#access_token=jwt_secret"
    );

    await act(async () => {
      root.render(createElement(FeedbackModal, { open: true, onOpenChange: vi.fn() }));
    });

    const textarea = document.body.querySelector("textarea");
    expect(textarea).not.toBeNull();

    const valueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value"
    )?.set;

    await act(async () => {
      valueSetter?.call(textarea, "Great menu layout!");
      textarea!.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const buttons = Array.from(document.body.querySelectorAll("button"));
    const submitButton = buttons.find((b) => /send feedback/i.test(b.textContent ?? ""));
    expect(submitButton).toBeDefined();
    expect(submitButton!.disabled).toBe(false);

    await act(async () => {
      submitButton!.click();
      await Promise.resolve();
    });

    expect(invokeMock).toHaveBeenCalledTimes(1);
    const [fnName, options] = invokeMock.mock.calls[0] as [
      string,
      { body: { currentUrl: string; message: string; category: string } },
    ];
    expect(fnName).toBe("submit-feedback");
    expect(options.body.currentUrl).toBe(`${window.location.origin}/checkout-return`);
    expect(options.body.currentUrl).not.toContain("?");
    expect(options.body.currentUrl).not.toContain("#");
    expect(options.body.currentUrl).not.toContain("_ptxn");
    expect(options.body.currentUrl).not.toContain("session_id");
    expect(options.body.currentUrl).not.toContain("access_token");
  });

  it("guards submit-feedback entrypoint and FeedbackModal against regressions", () => {
    const modalSource = readFileSync(resolve("src/components/FeedbackModal.tsx"), "utf8");
    expect(modalSource).not.toContain("window.location.href");

    const entrypointSource = readFileSync(
      resolve("supabase/functions/submit-feedback/index.ts"),
      "utf8"
    );
    expect(entrypointSource).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(entrypointSource).toContain('rpc("check_rate_limit"');
    expect(entrypointSource).toContain('from("feedback").insert');
  });
});
