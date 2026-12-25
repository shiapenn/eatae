// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

const langState = vi.hoisted(() => ({ current: "en" as "en" | "zh" }));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: langState.current,
    t: langState.current === "zh" ? zh : en,
  }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ subscription: { tier: "free" }, usage: null }),
}));
vi.mock("@/hooks/useUpgradeTriggers", () => ({
  useUpgradeTriggers: () => ({ triggerUpgrade: vi.fn(), showUpgradeModal: false }),
}));
vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/hooks/useGooglePlaces", () => ({
  useGooglePlaces: () => ({ isLoaded: false, error: "unavailable" }),
}));
vi.mock("@/components/EquipmentAccordion", () => ({
  EquipmentAccordion: () => null,
  PREMIUM_DEVICES: [],
}));
vi.mock("@/components/PreferencesAccordion", () => ({ PreferencesAccordion: () => null }));
vi.mock("@/components/SeasonalAtmosphereSelector", () => ({
  SeasonalAtmosphereSelector: () => null,
}));
vi.mock("@/components/UpgradeTriggerModal", () => ({ UpgradeTriggerModal: () => null }));

import { InputForm } from "@/components/InputForm";
import { CURRENCY_BUDGET_CONFIG } from "@/config/budgetLimits";
import { ISO_COUNTRY_CURRENCY } from "@/config/countryCurrency.generated";
import { detectCurrencyFromLocation } from "@/config/currencyDirectory";
import { getCurrencyForCountry, isSupportedCurrency } from "@/lib/locationCurrency";
import { CURRENCIES } from "@/types/menu";

const TIER1_COUNTRY_EXPECTATIONS: Array<[string, string]> = [
  ["RU", "RUB"],
  ["GE", "GEL"],
  ["AM", "AMD"],
  ["AZ", "AZN"],
  ["AW", "AWG"],
  ["BM", "BMD"],
  ["DJ", "DJF"],
  ["KY", "KYD"],
  ["AG", "XCD"],
  ["CW", "XCG"],
  ["CV", "CVE"],
  ["KM", "KMF"],
  ["ST", "STN"],
  ["PF", "XPF"],
  ["FK", "FKP"],
  ["GI", "GIP"],
  ["SH", "SHP"],
];

describe("P7 currency coverage, Tier 1 support, unsupported notice, and anti-regression guards", () => {
  beforeEach(() => {
    langState.current = "en";
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Offline in tests"));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("supports RUB for Moscow and Saint Petersburg and all 17 Tier 1 countries offline", async () => {
    for (const [countryCode, expectedCurrency] of TIER1_COUNTRY_EXPECTATIONS) {
      const detected = await getCurrencyForCountry({ countryCode });
      expect(detected, `offline country ${countryCode}`).toBe(expectedCurrency);
      expect(isSupportedCurrency(expectedCurrency), `isSupported(${expectedCurrency})`).toBe(true);
    }
  });

  it("detects RUB for free-text Moscow, Saint Petersburg, Russia, 莫斯科, 俄罗斯 and Tier 1 names", () => {
    expect(detectCurrencyFromLocation("Moscow")).toBe("RUB");
    expect(detectCurrencyFromLocation("Saint Petersburg")).toBe("RUB");
    expect(detectCurrencyFromLocation("Russia")).toBe("RUB");
    expect(detectCurrencyFromLocation("莫斯科")).toBe("RUB");
    expect(detectCurrencyFromLocation("俄罗斯")).toBe("RUB");
    expect(detectCurrencyFromLocation("Tbilisi, Georgia")).toBe("GEL");
    expect(detectCurrencyFromLocation("Armenia")).toBe("AMD");
    expect(detectCurrencyFromLocation("Azerbaijan")).toBe("AZN");
    expect(detectCurrencyFromLocation("Mumbai, India")).toBe("INR");
  });

  it("shows a non-blocking localized notice and keeps current currency when an unsupported Tier 2 currency is detected", async () => {
    // Mock Nominatim search returning Asmara, Eritrea (countryCode: ER -> ERN, Tier 2 unsupported)
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("nominatim.openstreetmap.org")) {
        return new Response(
          JSON.stringify([
            {
              display_name: "Asmara, Eritrea",
              address: { city: "Asmara", country: "Eritrea", country_code: "er" },
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(
          createElement(InputForm, {
            onGenerate: vi.fn(),
            initialInput: {
              location: "",
              date: "2026-12-19",
              persons: 4,
              budget: 50,
              currency: "EUR",
              language: "en",
              devices: [],
              specialIngredient: "",
            },
          })
        );
      });

      const locationInput = host.querySelector<HTMLInputElement>("#location-input");
      if (!locationInput) throw new Error("#location-input not found");

      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        setter?.call(locationInput, "Asmara");
        locationInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => {
        locationInput.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
        );
        await new Promise((resolve) => setTimeout(resolve, 40));
      });

      const asmaraBtn = [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Asmara, Eritrea")
      );
      if (!asmaraBtn) throw new Error("Asmara suggestion not found");
      await act(async () => asmaraBtn.click());
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
      });

      // Currency stays EUR
      const currencyTrigger = host.querySelector('[role="combobox"]');
      expect(currencyTrigger?.textContent?.trim().split(/\s+/)[0]).toBe("EUR");

      // Non-blocking inline notice appears
      const notice = host.querySelector('[role="status"]');
      expect(notice).not.toBeNull();
      expect(notice?.textContent).toContain("ERN");
      expect(notice?.textContent).toContain("EUR");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("anti-regression guard: every CURRENCIES entry has client budget config, server cap, and FX entry", async () => {
    const budgetLimitsSrc = readFileSync(
      "supabase/functions/generate-menu/budget-limits.ts",
      "utf8"
    );
    const promptEngineerSrc = readFileSync(
      "supabase/functions/generate-menu/prompt-engineer.ts",
      "utf8"
    );
    let generatedServerSrc = "";
    try {
      generatedServerSrc = readFileSync(
        "supabase/functions/generate-menu/currency-coverage.generated.ts",
        "utf8"
      );
    } catch {
      generatedServerSrc = "";
    }
    const combinedBudgetSrc = `${budgetLimitsSrc}\n${generatedServerSrc}`;
    const combinedFxSrc = `${promptEngineerSrc}\n${generatedServerSrc}`;

    const missingClientBudget: string[] = [];
    const missingServerCap: string[] = [];
    const missingFx: string[] = [];

    for (const { code } of CURRENCIES) {
      if (!(code in CURRENCY_BUDGET_CONFIG)) missingClientBudget.push(code);
      if (!new RegExp(`\\b${code}\\s*:`).test(combinedBudgetSrc)) missingServerCap.push(code);
      if (!new RegExp(`\\b${code}\\s*:`).test(combinedFxSrc)) missingFx.push(code);
    }

    expect(missingClientBudget, "missing client CURRENCY_BUDGET_CONFIG").toEqual([]);
    expect(missingServerCap, "missing server CURRENCY_MAX_BUDGET").toEqual([]);
    expect(missingFx, "missing server APPROX_CURRENCY_UNITS_PER_USD").toEqual([]);
  });

  it("anti-regression guard: every currency in countryCurrency.generated.ts is either supported or listed in UNSUPPORTED_CURRENCIES", async () => {
    const modPath = "../config/tier1Currencies.generated";
    const mod = (await import(/* @vite-ignore */ modPath)) as {
      UNSUPPORTED_CURRENCIES: Record<string, string>;
    };
    const unsupported = new Set(Object.keys(mod.UNSUPPORTED_CURRENCIES));
    const supported = new Set<string>(CURRENCIES.map((c) => c.code));

    const silentGaps: string[] = [];
    for (const [country, currency] of Object.entries(ISO_COUNTRY_CURRENCY)) {
      if (!supported.has(currency) && !unsupported.has(currency)) {
        silentGaps.push(`${country}:${currency}`);
      }
    }
    expect(silentGaps).toEqual([]);
  });
});
