// @vitest-environment jsdom
/** ## Modification Guide: assert SDK loading and editable fallback behavior, not UI copy. */
import { act, createElement, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/i18n/LanguageContext", () => ({ useLanguage: () => ({ language: "en" }) }));
afterEach(() => {
  vi.unstubAllEnvs();
  document.getElementById("google-places-script")?.remove();
});
describe("Google location SDK recovery", () => {
  it("shares one in-flight script and restores manual input after SDK auth failure", async () => {
    vi.stubEnv("VITE_GOOGLE_PLACES_API_KEY", "public-test-key");
    const { useGooglePlaces } = await import("../hooks/useGooglePlaces");
    let error: string | null = null;
    function Harness() {
      const inputRef = useRef<HTMLInputElement>(null);
      error = useGooglePlaces({ inputRef, onPlaceSelect: () => {}, types: ["(cities)"] }).error;
      return createElement("input", { ref: inputRef });
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Harness)));
    const original = document.getElementById("google-places-script");
    await act(async () => root.render(createElement(Harness)));
    expect(document.getElementById("google-places-script")).toBe(original);
    const input = host.querySelector("input");
    if (!input) throw new Error("Input missing");
    input.disabled = true;
    const sdkWindow = window as Window & { gm_authFailure?: () => void };
    await act(async () => sdkWindow.gm_authFailure?.());
    expect(error).not.toBeNull();
    expect(input.disabled).toBe(false);
    await act(async () => root.unmount());
    host.remove();
  });
});
