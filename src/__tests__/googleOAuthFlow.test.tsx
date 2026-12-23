// @vitest-environment jsdom
/**
 * Verifies Google sign-in in AuthModal invokes Supabase OAuth directly with the
 * expected redirectTo target and handles errors gracefully.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";

const mocks = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/i18n/LanguageContext", async () => {
  const enJson = (await import("@/i18n/locales/en.json")).default;
  return {
    useLanguage: () => ({ t: enJson, language: "en" as const }),
  };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: vi.fn() },
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithOAuth: mocks.signInWithOAuth,
      resend: vi.fn(),
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      resetPasswordForEmail: vi.fn(),
    },
  },
}));

vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));

import { AuthModal } from "@/components/AuthModal";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.signInWithOAuth.mockReset();
  mocks.toastError.mockReset();
  mocks.toastSuccess.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

async function renderModal(props: { redirectUri?: string } = {}) {
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(AuthModal, {
          open: true,
          onOpenChange: () => {},
          defaultMode: "signin",
          ...props,
        })
      )
    );
  });
}

function googleButton(): HTMLButtonElement {
  const btn = [...document.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(en.auth.continueWithGoogle)
  );
  if (!btn) throw new Error("Google sign-in button not found");
  return btn;
}

describe("AuthModal Supabase Google OAuth", () => {
  it("starts Google OAuth via supabase.auth.signInWithOAuth with window.location.origin by default", async () => {
    mocks.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });
    await renderModal();
    await act(async () => {
      googleButton().click();
    });

    expect(mocks.signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("forwards a custom redirectUri (e.g. checkout return URL) to redirectTo", async () => {
    mocks.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });
    const customRedirect = "https://eatae.xyz/checkout/return?txn=txn_123";
    await renderModal({ redirectUri: customRedirect });
    await act(async () => {
      googleButton().click();
    });

    expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: customRedirect },
    });
  });

  it("shows the provider error message when signInWithOAuth returns an error", async () => {
    mocks.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: null },
      error: { message: "Unsupported provider: provider is not enabled" },
    });
    await renderModal();
    await act(async () => {
      googleButton().click();
    });

    expect(mocks.toastError).toHaveBeenCalledWith("Unsupported provider: provider is not enabled");
  });

  it("shows the localized fallback toast when signInWithOAuth throws", async () => {
    mocks.signInWithOAuth.mockRejectedValue(new TypeError("Network error"));
    await renderModal();
    await act(async () => {
      googleButton().click();
    });

    expect(mocks.toastError).toHaveBeenCalledWith(en.messages.googleSignInFailed);
  });
});
