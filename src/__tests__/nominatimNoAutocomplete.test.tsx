// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

const langState = vi.hoisted(() => ({ current: "en" as "en" | "zh" }));

const searchLocationSuggestionsMock = vi.hoisted(() => vi.fn());

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: langState.current,
    t: langState.current === "zh" ? zh : en,
  }),
}));

vi.mock("@/hooks/useGooglePlaces", () => ({
  useGooglePlaces: () => ({ isLoaded: false, error: "unavailable" }),
}));

vi.mock("@/lib/locationCurrency", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/locationCurrency")>("@/lib/locationCurrency");
  return {
    ...actual,
    searchLocationSuggestions: (...args: unknown[]) => searchLocationSuggestionsMock(...args),
  };
});

import { LocationInput } from "@/components/LocationInput";

function ControlledLocationForm({ onSubmit }: { onSubmit?: () => void }) {
  const [value, setValue] = useState("");
  return createElement(
    "form",
    {
      onSubmit: (e: Event) => {
        e.preventDefault();
        onSubmit?.();
      },
    },
    createElement(LocationInput, {
      value,
      onChange: setValue,
    })
  );
}

function setInputValue(input: HTMLInputElement, nextValue: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, nextValue);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("OSMF Nominatim compliance: zero keystroke auto-complete in fallback mode", () => {
  beforeEach(() => {
    langState.current = "en";
    searchLocationSuggestionsMock.mockReset();
    searchLocationSuggestionsMock.mockResolvedValue([
      { label: "Chengdu, China", country: "China", countryCode: "CN" },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("filters offline defaults while typing and makes 0 Nominatim network calls even after >500ms", async () => {
    vi.useFakeTimers();

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(ControlledLocationForm));
      });

      const input = host.querySelector<HTMLInputElement>("#location-input");
      if (!input) throw new Error("#location-input not found");

      await act(async () => {
        input.focus();
        setInputValue(input, "Sha");
      });

      // Wait well past the old 300ms debounce window
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });

      expect(searchLocationSuggestionsMock).toHaveBeenCalledTimes(0);

      // Offline bilingual city list should be filtered synchronously to Shanghai, China
      const labels = [...host.querySelectorAll("button")].map((b) => b.textContent?.trim());
      expect(labels).toContain("Shanghai, China");
      expect(labels).not.toContain("London, UK");

      // Typing a non-default city + compositionEnd must still make 0 network calls
      await act(async () => {
        input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
        setInputValue(input, "Chengdu");
        input.dispatchEvent(
          new CompositionEvent("compositionend", { bubbles: true, data: "Chengdu" })
        );
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });

      expect(searchLocationSuggestionsMock).toHaveBeenCalledTimes(0);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("pressing Enter invokes searchLocationSuggestions exactly once, prevents form submit, and renders suggestions", async () => {
    const onSubmit = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(ControlledLocationForm, { onSubmit }));
      });

      const input = host.querySelector<HTMLInputElement>("#location-input");
      if (!input) throw new Error("#location-input not found");

      await act(async () => {
        input.focus();
        setInputValue(input, "Chengdu");
      });

      expect(searchLocationSuggestionsMock).toHaveBeenCalledTimes(0);

      const enterEvent = new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      });
      await act(async () => {
        input.dispatchEvent(enterEvent);
        await Promise.resolve();
      });

      expect(enterEvent.defaultPrevented).toBe(true);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(searchLocationSuggestionsMock).toHaveBeenCalledTimes(1);
      expect(searchLocationSuggestionsMock).toHaveBeenCalledWith(
        "Chengdu",
        expect.objectContaining({ limit: 6, language: "en" })
      );

      const resultBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Chengdu, China"
      );
      expect(resultBtn).toBeTruthy();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("clicking the explicit Search location button invokes searchLocationSuggestions exactly once and renders suggestions", async () => {
    langState.current = "zh";
    searchLocationSuggestionsMock.mockResolvedValue([
      { label: "成都, 中国", country: "中国", countryCode: "CN" },
    ]);

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(ControlledLocationForm));
      });

      const input = host.querySelector<HTMLInputElement>("#location-input");
      if (!input) throw new Error("#location-input not found");

      // Search button hidden while input is empty
      expect(host.querySelector('button[aria-label="Search location"]')).toBeNull();

      await act(async () => {
        input.focus();
        setInputValue(input, "成都");
      });

      expect(searchLocationSuggestionsMock).toHaveBeenCalledTimes(0);

      const searchBtn = host.querySelector<HTMLButtonElement>(
        'button[aria-label="Search location"]'
      );
      if (!searchBtn) throw new Error('button[aria-label="Search location"] not found');

      await act(async () => {
        searchBtn.click();
        await Promise.resolve();
      });

      expect(searchLocationSuggestionsMock).toHaveBeenCalledTimes(1);
      expect(searchLocationSuggestionsMock).toHaveBeenCalledWith(
        "成都",
        expect.objectContaining({ limit: 6, language: "zh" })
      );

      const resultBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "成都, 中国"
      );
      expect(resultBtn).toBeTruthy();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });
});
