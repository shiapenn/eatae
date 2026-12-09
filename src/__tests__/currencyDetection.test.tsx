// @vitest-environment jsdom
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
import { getCurrencyForCountry, isSupportedCurrency } from "@/lib/locationCurrency";
import { detectCurrencyFromLocation } from "@/types/menu";

const RESTCOUNTRIES_DEPRECATED_PAYLOAD = {
  success: false,
  data: null,
  errors: [
    {
      message:
        "This API version has been deprecated. Please visit https://restcountries.com/docs/countries/legacy-api-deprecation to migrate to our new version (v5).",
      code: "countries.version_deprecated",
    },
  ],
};

// All 15 default English suggestions from src/hooks/useNominatimSearch.ts
const DEFAULT_EN_EXPECTATIONS: Array<{ label: string; expected: string }> = [
  { label: "New York City, USA", expected: "USD" },
  { label: "Shanghai, China", expected: "CNY" },
  { label: "Osaka, Japan", expected: "JPY" },
  { label: "Berlin, Germany", expected: "EUR" },
  { label: "Mumbai, India", expected: "INR" },
  { label: "London, UK", expected: "GBP" },
  { label: "Paris, France", expected: "EUR" },
  { label: "Bologna, Italy", expected: "EUR" },
  { label: "Melbourne, Australia", expected: "AUD" },
  { label: "Seoul, South Korea", expected: "KRW" },
  { label: "Barcelona, Spain", expected: "EUR" },
  { label: "Mexico City, Mexico", expected: "MXN" },
  { label: "Bangkok, Thailand", expected: "THB" },
  { label: "Ho Chi Minh City, Vietnam", expected: "VND" },
  { label: "Lima, Peru", expected: "PEN" },
];

// All 15 default Chinese suggestions from src/hooks/useNominatimSearch.ts
const DEFAULT_ZH_EXPECTATIONS: Array<{ label: string; expected: string }> = [
  { label: "纽约市, 美国", expected: "USD" },
  { label: "上海, 中国", expected: "CNY" },
  { label: "大阪, 日本", expected: "JPY" },
  { label: "柏林, 德国", expected: "EUR" },
  { label: "孟买, 印度", expected: "INR" },
  { label: "伦敦, 英国", expected: "GBP" },
  { label: "巴黎, 法国", expected: "EUR" },
  { label: "博洛尼亚, 意大利", expected: "EUR" },
  { label: "墨尔本, 澳大利亚", expected: "AUD" },
  { label: "首尔, 韩国", expected: "KRW" },
  { label: "巴塞罗那, 西班牙", expected: "EUR" },
  { label: "墨西哥城, 墨西哥", expected: "MXN" },
  { label: "曼谷, 泰国", expected: "THB" },
  { label: "胡志明市, 越南", expected: "VND" },
  { label: "利马, 秘鲁", expected: "PEN" },
];

// Complete snapshot of all 86 legacy LOCATION_CURRENCY_MAP entries from src/types/menu.ts
const LEGACY_LOCATION_MAP_SNAPSHOT: Record<string, string> = {
  "united states": "USD",
  usa: "USD",
  us: "USD",
  america: "USD",
  "new york": "USD",
  "los angeles": "USD",
  "san francisco": "USD",
  chicago: "USD",
  china: "CNY",
  shanghai: "CNY",
  beijing: "CNY",
  guangzhou: "CNY",
  shenzhen: "CNY",
  "hong kong": "HKD",
  singapore: "SGD",
  australia: "AUD",
  sydney: "AUD",
  melbourne: "AUD",
  brisbane: "AUD",
  "new zealand": "NZD",
  auckland: "NZD",
  wellington: "NZD",
  canada: "CAD",
  toronto: "CAD",
  vancouver: "CAD",
  uk: "GBP",
  "united kingdom": "GBP",
  london: "GBP",
  manchester: "GBP",
  europe: "EUR",
  france: "EUR",
  germany: "EUR",
  italy: "EUR",
  spain: "EUR",
  paris: "EUR",
  berlin: "EUR",
  rome: "EUR",
  madrid: "EUR",
  japan: "JPY",
  tokyo: "JPY",
  osaka: "JPY",
  korea: "KRW",
  "south korea": "KRW",
  seoul: "KRW",
  thailand: "THB",
  bangkok: "THB",
  taiwan: "TWD",
  taipei: "TWD",
  vietnam: "VND",
  "ho chi minh": "VND",
  hanoi: "VND",
  indonesia: "IDR",
  jakarta: "IDR",
  malaysia: "MYR",
  "kuala lumpur": "MYR",
  philippines: "PHP",
  manila: "PHP",
  peru: "PEN",
  lima: "PEN",
  brazil: "BRL",
  "sao paulo": "BRL",
  "rio de janeiro": "BRL",
  colombia: "COP",
  bogota: "COP",
  argentina: "ARS",
  "buenos aires": "ARS",
  chile: "CLP",
  santiago: "CLP",
  mexico: "MXN",
  "mexico city": "MXN",
  dubai: "AED",
  uae: "AED",
  "saudi arabia": "SAR",
  riyadh: "SAR",
  "south africa": "ZAR",
  johannesburg: "ZAR",
  "cape town": "ZAR",
  switzerland: "CHF",
  zurich: "CHF",
  geneva: "CHF",
  sweden: "SEK",
  stockholm: "SEK",
  norway: "NOK",
  oslo: "NOK",
  denmark: "DKK",
  copenhagen: "DKK",
};

async function selectDefaultSuggestionAndReadCurrency(
  label: string,
  language: "en" | "zh",
  initialCurrency = "CHF"
): Promise<string> {
  langState.current = language;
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
            currency: initialCurrency,
            language: language === "zh" ? "cn" : "en",
            devices: [],
            specialIngredient: "",
          },
        })
      );
    });

    // Click location input (#location-input) to open the fallback suggestions dropdown
    const locationInput = host.querySelector<HTMLInputElement>("#location-input");
    if (!locationInput) throw new Error("Location input (#location-input) not found");
    await act(async () => {
      locationInput.click();
    });

    // Find and click the matching suggestion button
    const suggestionBtn = [...host.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === label
    );
    if (!suggestionBtn) throw new Error(`Suggestion button not found for "${label}"`);

    await act(async () => {
      suggestionBtn.click();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });

    const currencyTrigger = host.querySelector('[role="combobox"]');
    const text = currencyTrigger?.textContent?.trim() ?? "";
    return text.split(/\s+/)[0] ?? text;
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
}

describe("P6 currency auto-detection (InputForm + LocationInput + offline ISO table)", () => {
  beforeEach(() => {
    langState.current = "en";
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("restcountries.com")) {
        return new Response(JSON.stringify(RESTCOUNTRIES_DEPRECATED_PAYLOAD), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('updates Currency to INR when selecting "Mumbai, India" from default suggestions', async () => {
    const currency = await selectDefaultSuggestionAndReadCurrency("Mumbai, India", "en", "USD");
    expect(currency).toBe("INR");
  });

  it("updates Currency for ALL 15 default English suggestions when RestCountries returns version_deprecated", async () => {
    const failures: string[] = [];
    for (const { label, expected } of DEFAULT_EN_EXPECTATIONS) {
      const start = expected === "CHF" ? "USD" : "CHF";
      const actual = await selectDefaultSuggestionAndReadCurrency(label, "en", start);
      if (actual !== expected) {
        failures.push(`${label}: expected ${expected}, got ${actual}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("updates Currency for ALL 15 default Chinese suggestions when RestCountries returns version_deprecated", async () => {
    const failures: string[] = [];
    for (const { label, expected } of DEFAULT_ZH_EXPECTATIONS) {
      const start = expected === "CHF" ? "USD" : "CHF";
      const actual = await selectDefaultSuggestionAndReadCurrency(label, "zh", start);
      if (actual !== expected) {
        failures.push(`${label}: expected ${expected}, got ${actual}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("detects INR for Mumbai, Delhi, and Bangalore via detectCurrencyFromLocation", () => {
    expect(detectCurrencyFromLocation("Mumbai, India")).toBe("INR");
    expect(detectCurrencyFromLocation("New Delhi")).toBe("INR");
    expect(detectCurrencyFromLocation("Bangalore")).toBe("INR");
  });

  it("preserves 100% parity for all 86 legacy LOCATION_CURRENCY_MAP entries", () => {
    for (const [location, expected] of Object.entries(LEGACY_LOCATION_MAP_SNAPSHOT)) {
      expect(detectCurrencyFromLocation(location), `legacy entry "${location}"`).toBe(expected);
    }
  });

  it("resolves ISO alpha-2 country codes offline even when fetch rejects (Unicode CLDR v49)", async () => {
    vi.restoreAllMocks();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new TypeError("Network offline"));

    // Expected codes verified against Unicode CLDR v49 supplemental/currencyData.json
    const cases: Array<[string, string]> = [
      ["IN", "INR"],
      ["US", "USD"],
      ["GB", "GBP"],
      ["DE", "EUR"],
      ["FR", "EUR"],
      ["IT", "EUR"],
      ["ES", "EUR"],
      ["JP", "JPY"],
      ["CN", "CNY"],
      ["KR", "KRW"],
      ["AU", "AUD"],
      ["MX", "MXN"],
      ["TH", "THB"],
      ["VN", "VND"],
      ["PE", "PEN"],
      ["CH", "CHF"],
      ["BR", "BRL"],
      ["ZA", "ZAR"],
    ];

    for (const [countryCode, expected] of cases) {
      const actual = await getCurrencyForCountry({ countryCode });
      expect(actual, `offline lookup for ${countryCode}`).toBe(expected);
      expect(isSupportedCurrency(expected)).toBe(true);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps unsupported currencies from overwriting the selected currency (existing semantics)", async () => {
    // ER (Eritrea) -> ERN in CLDR v49; ERN is not in CURRENCIES (120 supported)
    expect(isSupportedCurrency("ERN")).toBe(false);
    const detected = await getCurrencyForCountry({ countryCode: "ER" });
    if (detected !== null) {
      expect(isSupportedCurrency(detected)).toBe(false);
    }
  });

  it("pins current InputForm manual-currency semantics: selecting a new location updates currency while keeping a manually edited budget", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(
          createElement(InputForm, {
            onGenerate: vi.fn(),
            initialInput: {
              location: "Paris, France",
              date: "2026-12-19",
              persons: 4,
              budget: 123,
              currency: "EUR",
              language: "en",
              devices: [],
              specialIngredient: "",
            },
          })
        );
      });

      const locationInput = host.querySelector<HTMLInputElement>("#location-input");
      if (!locationInput) throw new Error("Location input (#location-input) not found");
      // Clear location to show defaults, then click input and select "Mumbai, India"
      const clearBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Clear location"]');
      if (clearBtn) {
        await act(async () => clearBtn.click());
      }
      await act(async () => {
        locationInput.click();
      });
      const mumbaiBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Mumbai, India"
      );
      if (!mumbaiBtn) throw new Error("Mumbai suggestion not found");
      await act(async () => mumbaiBtn.click());
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
      });

      const currencyTrigger = host.querySelector('[role="combobox"]');
      expect(currencyTrigger?.textContent?.trim().split(/\s+/)[0]).toBe("INR");
      // Manually-provided initial budget (budgetTouchedRef = true) is preserved
      const inputs = [...host.querySelectorAll<HTMLInputElement>("input")];
      expect(inputs.some((el) => el.value === "123")).toBe(true);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });
});
