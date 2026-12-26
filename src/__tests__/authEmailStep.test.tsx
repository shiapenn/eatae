// @vitest-environment jsdom
/** ## Modification Guide: email-step status flows for Log In and Create Account (EN and ZH).
 * The auth client and the status function are mocked; the real AuthModal, hook, decision
 * and notice render. No network. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import {
  decideEmailStep,
  lookupEmailStatus,
  parseEmailStatus,
  type EmailLookup,
} from "@/lib/emailStatus";

const mocks = vi.hoisted(() => ({
  language: "en" as "en" | "zh",
  invoke: vi.fn(),
  resend: vi.fn(),
  signUp: vi.fn(),
  signIn: vi.fn(),
  google: vi.fn(),
}));

vi.mock("@/i18n/LanguageContext", async () => {
  const enJson = (await import("@/i18n/locales/en.json")).default;
  const zhJson = (await import("@/i18n/locales/zh.json")).default;
  return {
    useLanguage: () => ({ t: mocks.language === "zh" ? zhJson : enJson, language: mocks.language }),
  };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: mocks.invoke },
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      resend: mocks.resend,
      signUp: mocks.signUp,
      signInWithPassword: mocks.signIn,
      signInWithOAuth: mocks.google,
      resetPasswordForEmail: vi.fn(),
    },
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { AuthModal } from "@/components/AuthModal";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.invoke.mockReset();
  mocks.resend.mockReset();
  mocks.signUp.mockReset();
  mocks.signIn.mockReset();
  mocks.google.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

const httpError = (status: number, body: unknown) => ({
  context: new Response(JSON.stringify(body), { status }),
});

async function render(mode: "signin" | "signup") {
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(AuthModal, { open: true, onOpenChange: () => {}, defaultMode: mode })
      )
    );
  });
}

async function continueWith(email: string) {
  const input = document.querySelector<HTMLInputElement>('input[type="email"]')!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, email);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    input.form!.requestSubmit();
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

const notice = () => document.querySelector('[data-testid="auth-email-notice"]');
const subtitle = () => document.querySelector('[role="dialog"] p')?.textContent;
const emailValue = () => document.querySelector<HTMLInputElement>('input[type="email"]')?.value;
const hasPassword = () => !!document.querySelector('input[type="password"]');

describe("decideEmailStep", () => {
  const s = (status: "registered" | "not_registered" | "unconfirmed", provider = null) =>
    ({ kind: "status", status, provider }) as EmailLookup;
  it.each([
    ["signup", s("registered"), { mode: "signin", step: "email", notice: "accountExists" }],
    ["signin", s("registered"), { mode: "signin", step: "password", notice: null }],
    ["signin", s("not_registered"), { mode: "signup", step: "email", notice: "noAccount" }],
    ["signup", s("not_registered"), { mode: "signup", step: "password", notice: null }],
    ["signin", s("unconfirmed"), { mode: "signin", step: "email", notice: "unconfirmed" }],
    ["signup", s("unconfirmed"), { mode: "signup", step: "email", notice: "unconfirmed" }],
    [
      "signup",
      { kind: "status", status: "registered", provider: "google" },
      { mode: "signin", step: "email", notice: "providerGoogle" },
    ],
    [
      "signin",
      { kind: "status", status: "registered", provider: "other" },
      { mode: "signin", step: "email", notice: "providerOther" },
    ],
    [
      "signup",
      { kind: "rate_limited" },
      { mode: "signup", step: "password", notice: "rateLimited" },
    ],
    [
      "signin",
      { kind: "unavailable" },
      { mode: "signin", step: "password", notice: "unavailable" },
    ],
  ] as const)("%s + %j", (mode, lookup, expected) => {
    expect(decideEmailStep(mode, lookup as EmailLookup)).toEqual(expected);
  });
});

describe("lookupEmailStatus", () => {
  it("accepts only {status[, provider]} bodies", () => {
    expect(parseEmailStatus({ status: "registered" })).toEqual({
      kind: "status",
      status: "registered",
      provider: null,
    });
    expect(parseEmailStatus({ status: "registered", user_id: "x" })).toEqual({
      kind: "unavailable",
    });
    expect(parseEmailStatus({ status: "not_registered", provider: "google" })).toEqual({
      kind: "unavailable",
    });
    expect(parseEmailStatus(null)).toEqual({ kind: "unavailable" });
  });
  it("maps 429 to rate_limited and outages/transport errors to unavailable", async () => {
    const call = (r: unknown) => vi.fn(async () => r as { data: unknown; error: unknown });
    expect(
      await lookupEmailStatus("a@b.co", call({ data: null, error: httpError(429, {}) }))
    ).toEqual({ kind: "rate_limited" });
    expect(
      await lookupEmailStatus("a@b.co", call({ data: null, error: httpError(503, {}) }))
    ).toEqual({ kind: "unavailable" });
    expect(
      await lookupEmailStatus(
        "a@b.co",
        vi.fn(async () => {
          throw new TypeError("Failed to fetch");
        })
      )
    ).toEqual({ kind: "unavailable" });
  });
});

describe.each(["en", "zh"] as const)("AuthModal email step (%s)", (language) => {
  const t = language === "zh" ? zh : en;
  beforeEach(() => {
    mocks.language = language;
  });

  it("Create Account + registered switches to Log In with the email prefilled", async () => {
    mocks.invoke.mockResolvedValue({ data: { status: "registered" }, error: null });
    await render("signup");
    await continueWith("Known@Example.test");
    expect(mocks.invoke).toHaveBeenCalledWith("check-email-status", {
      body: { email: "known@example.test" },
    });
    expect(subtitle()).toBe(t.auth.logInSubtitle);
    expect(emailValue()).toBe("Known@Example.test");
    expect(notice()?.textContent).toContain(t.auth.notices.accountExists);
    expect(notice()?.getAttribute("role")).toBe("status");
    expect(document.activeElement).toBe(document.querySelector('input[type="email"]'));
    expect(document.querySelector('input[type="email"]')?.nextElementSibling).toBeNull();
    expect(document.querySelector("form")?.children[1]?.contains(notice())).toBe(true);
    // Continue again goes to the password step without a second lookup.
    await continueWith("Known@Example.test");
    expect(hasPassword()).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
  });

  it("Log In + not registered switches to Create Account; sign-up still uses the auth service", async () => {
    mocks.invoke.mockResolvedValue({ data: { status: "not_registered" }, error: null });
    mocks.signUp.mockResolvedValue({
      data: { user: { identities: [{ id: "i" }] }, session: null },
      error: null,
    });
    await render("signin");
    await continueWith("new@example.test");
    expect(subtitle()).toBe(t.auth.signUpSubtitle);
    expect(emailValue()).toBe("new@example.test");
    expect(notice()?.textContent).toContain(t.auth.notices.noAccount);
    expect(document.activeElement).toBe(document.querySelector('input[type="email"]'));
    expect(notice()?.getAttribute("aria-live")).toBe("polite");
    await continueWith("new@example.test");
    expect(hasPassword()).toBe(true);
    const pw = document.querySelector<HTMLInputElement>('input[type="password"]')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(pw, "goodpass1");
      pw.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => pw.form!.requestSubmit());
    expect(mocks.signUp).toHaveBeenCalledWith(
      expect.objectContaining({ email: "new@example.test", password: "goodpass1" })
    );
    expect(document.body.textContent).toContain(t.auth.checkEmail);
  });

  it("Log In + registered goes straight to the password step with no notice", async () => {
    mocks.invoke.mockResolvedValue({ data: { status: "registered" }, error: null });
    await render("signin");
    await continueWith("known@example.test");
    expect(hasPassword()).toBe(true);
    expect(notice()).toBeNull();
  });

  it.each(["signin", "signup"] as const)(
    "unconfirmed in %s offers a resend that sends the confirmation email",
    async (mode) => {
      mocks.invoke.mockResolvedValue({ data: { status: "unconfirmed" }, error: null });
      mocks.resend.mockResolvedValue({ data: {}, error: null });
      await render(mode);
      await continueWith("pending@example.test");
      expect(subtitle()).toBe(mode === "signin" ? t.auth.logInSubtitle : t.auth.signUpSubtitle);
      expect(notice()?.textContent).toContain(t.auth.notices.unconfirmed);
      const resend = [...notice()!.querySelectorAll("button")].find(
        (b) => b.textContent === t.auth.notices.resendConfirmation
      )!;
      await act(async () => resend.click());
      expect(mocks.resend).toHaveBeenCalledWith(
        expect.objectContaining({ type: "signup", email: "pending@example.test" })
      );
      expect(document.body.textContent).toContain(t.auth.checkEmail);
    }
  );

  it("a failed resend shows a friendly notice and keeps the resend action", async () => {
    mocks.invoke.mockResolvedValue({ data: { status: "unconfirmed" }, error: null });
    mocks.resend.mockResolvedValue({ data: null, error: { message: "429 over_email_send_rate" } });
    await render("signin");
    await continueWith("pending@example.test");
    await act(async () => (notice()!.querySelector("button") as HTMLButtonElement).click());
    expect(notice()?.textContent).toContain(t.auth.notices.resendFailed);
    expect(document.body.textContent).not.toContain("over_email_send_rate");
  });

  it("Google-only account points to Google sign-in in the Log In flow", async () => {
    mocks.invoke.mockResolvedValue({
      data: { status: "registered", provider: "google" },
      error: null,
    });
    mocks.google.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });
    await render("signup");
    await continueWith("google@example.test");
    expect(subtitle()).toBe(t.auth.logInSubtitle);
    expect(notice()?.textContent).toContain(t.auth.notices.providerGoogle);
    expect(hasPassword()).toBe(false);
    await act(async () => (notice()!.querySelector("button") as HTMLButtonElement).click());
    expect(mocks.google).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
  });

  it("other provider shows the generic provider notice", async () => {
    mocks.invoke.mockResolvedValue({
      data: { status: "registered", provider: "other" },
      error: null,
    });
    await render("signin");
    await continueWith("sso@example.test");
    expect(notice()?.textContent).toContain(t.auth.notices.providerOther);
  });

  it.each(["signin", "signup"] as const)(
    "function unreachable in %s: stays in the flow with a neutral message",
    async (mode) => {
      mocks.invoke.mockRejectedValue(new TypeError("Failed to fetch"));
      await render(mode);
      await continueWith("anyone@example.test");
      expect(subtitle()).toBe(mode === "signin" ? t.auth.logInSubtitle : t.auth.createFreeAccount);
      expect(hasPassword()).toBe(true);
      expect(notice()?.textContent).toContain(t.auth.notices.unavailable);
    }
  );

  it("rate limited shows the friendly 429 notice", async () => {
    mocks.invoke.mockResolvedValue({
      data: null,
      error: httpError(429, { code: "rate_limit_exceeded" }),
    });
    await render("signin");
    await continueWith("anyone@example.test");
    expect(notice()?.textContent).toContain(t.auth.notices.rateLimited);
    expect(hasPassword()).toBe(true);
  });

  it("sign-up answered with an identity-less user falls back to the Log In notice", async () => {
    mocks.invoke.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.signUp.mockResolvedValue({
      data: { user: { identities: [] }, session: null },
      error: null,
    });
    await render("signup");
    await continueWith("known@example.test");
    const pw = document.querySelector<HTMLInputElement>('input[type="password"]')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(pw, "goodpass1");
      pw.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => pw.form!.requestSubmit());
    expect(subtitle()).toBe(t.auth.logInSubtitle);
    expect(notice()?.textContent).toContain(t.auth.notices.accountExists);
  });
});

describe("notice copy", () => {
  it("EN/ZH define every notice key", () => {
    expect(Object.keys(zh.auth.notices).sort()).toEqual(Object.keys(en.auth.notices).sort());
    expect(en.auth.notices.accountExists).toBe(
      "An account with this email already exists. Log in instead."
    );
    expect(en.auth.notices.noAccount).toBe(
      "No account found for this email. Create one to get started."
    );
  });
});
