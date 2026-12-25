// @vitest-environment jsdom
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

let mockLanguage: "en" | "zh" = "en";

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({
    language: mockLanguage,
    t: mockLanguage === "zh" ? zh : en,
    setLanguage: vi.fn(),
  }),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ subscription: null, usage: null, limits: null }),
}));

vi.mock("@/hooks/useUpgradeTriggers", () => ({
  useUpgradeTriggers: () => ({
    triggerUpgrade: vi.fn(),
    checkMenuGenerationLimit: () => false,
    getTargetTier: () => "home_chef",
    activeTrigger: null,
    closeTrigger: vi.fn(),
  }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/components/SeasonalAtmosphereSelector", () => ({
  SeasonalAtmosphereSelector: () => null,
}));

vi.mock("@/components/PreferencesAccordion", () => ({
  PreferencesAccordion: () => null,
}));

vi.mock("@/components/EquipmentAccordion", () => ({
  EquipmentAccordion: () => null,
  PREMIUM_DEVICES: [],
}));

vi.mock("@/components/pricing", () => ({
  PaywallModal: () => null,
}));

vi.mock("@/hooks/useGooglePlaces", () => ({
  useGooglePlaces: () => ({ isLoaded: false, error: "unavailable" }),
}));

import { InputForm } from "@/components/InputForm";

function setInputValue(input: HTMLInputElement, nextValue: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, nextValue);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function submitNominatimSearch(input: HTMLInputElement) {
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
  );
}

function getSelectedCurrencyCode(host: HTMLElement): string {
  const trigger = host.querySelector('[role="combobox"]');
  return trigger?.textContent?.trim().split(/\s+/)[0] ?? "";
}

describe("P8 LocationInput + InputForm currency bugs (S1 race, blur guess, manual choice, S2 notice placement)", () => {
  beforeEach(() => {
    mockLanguage = "en";
    if (!HTMLElement.prototype.scrollIntoView) {
      HTMLElement.prototype.scrollIntoView = vi.fn();
    }
    if (!HTMLElement.prototype.hasPointerCapture) {
      HTMLElement.prototype.hasPointerCapture = () => false;
    }
    if (!HTMLElement.prototype.releasePointerCapture) {
      HTMLElement.prototype.releasePointerCapture = vi.fn();
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("S1 (blur-before-click & click-then-blur): typing 'Sing' and picking 'Singapore, Singapore' keeps SGD and is not overwritten by LAK", async () => {
    vi.useFakeTimers();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("nominatim.openstreetmap.org")) {
        const parsed = new URL(url);
        const q = parsed.searchParams.get("q");
        const limit = parsed.searchParams.get("limit");
        if (q === "Sing" && limit === "1") {
          return new Response(
            JSON.stringify([
              {
                display_name: "Sing District, Luang Namtha, Laos",
                address: { county: "Sing District", country: "Laos", country_code: "la" },
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (q === "Sing") {
          return new Response(
            JSON.stringify([
              {
                display_name: "Sing District, Luang Namtha, Laos",
                address: { county: "Sing District", country: "Laos", country_code: "la" },
              },
              {
                display_name: "Singapore, Singapore",
                address: { city: "Singapore", country: "Singapore", country_code: "sg" },
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    });

    for (const order of ["blur-before-click", "click-then-blur"] as const) {
      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      try {
        await act(async () => {
          root.render(createElement(InputForm, { onGenerate: vi.fn() }));
        });

        const locationInput = host.querySelector<HTMLInputElement>("#location-input");
        if (!locationInput) throw new Error("#location-input not found");

        await act(async () => {
          locationInput.focus();
          setInputValue(locationInput, "Sing");
        });
        await act(async () => {
          submitNominatimSearch(locationInput);
          await Promise.resolve();
        });

        const sgBtn = [...host.querySelectorAll("button")].find(
          (b) => b.textContent?.trim() === "Singapore, Singapore"
        );
        if (!sgBtn) throw new Error("Singapore suggestion not found");

        await act(async () => {
          if (order === "blur-before-click") {
            const mousedownEvent = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
            const notCanceled = sgBtn.dispatchEvent(mousedownEvent);
            if (notCanceled) {
              locationInput.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
            }
            sgBtn.click();
          } else {
            sgBtn.click();
            locationInput.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
          }
        });

        // Advance past the 150ms blur timeout window and flush microtasks
        await act(async () => {
          await vi.advanceTimersByTimeAsync(250);
        });

        expect(getSelectedCurrencyCode(host), `order=${order}`).toBe("SGD");
      } finally {
        await act(async () => root.unmount());
        host.remove();
      }
    }
  });

  it("S1 ('Singa' -> 'Singa, Peru'): keeps PEN and is not overwritten by Estonia EUR after blur", async () => {
    vi.useFakeTimers();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("nominatim.openstreetmap.org")) {
        const parsed = new URL(url);
        const q = parsed.searchParams.get("q");
        const limit = parsed.searchParams.get("limit");
        if (q === "Singa" && limit === "1") {
          return new Response(
            JSON.stringify([
              {
                display_name: "Singa, Võru County, Estonia",
                address: { village: "Singa", country: "Estonia", country_code: "ee" },
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (q === "Singa") {
          return new Response(
            JSON.stringify([
              {
                display_name: "Singa, Võru County, Estonia",
                address: { village: "Singa", country: "Estonia", country_code: "ee" },
              },
              {
                display_name: "Singa, Huánuco, Peru",
                address: { town: "Singa", country: "Peru", country_code: "pe" },
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    });

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(InputForm, { onGenerate: vi.fn() }));
      });

      const locationInput = host.querySelector<HTMLInputElement>("#location-input");
      if (!locationInput) throw new Error("#location-input not found");

      await act(async () => {
        locationInput.focus();
        setInputValue(locationInput, "Singa");
      });
      await act(async () => {
        submitNominatimSearch(locationInput);
        await Promise.resolve();
      });

      const peruBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Singa, Peru"
      );
      if (!peruBtn) throw new Error("Singa, Peru suggestion not found");

      await act(async () => {
        locationInput.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        peruBtn.click();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      expect(getSelectedCurrencyCode(host)).toBe("PEN");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("free-text blur for partial prefixes ('Sing', 'Singa') does not guess currency via Nominatim", async () => {
    vi.useFakeTimers();

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      return new Response(
        JSON.stringify([
          {
            display_name: "Sing District, Laos",
            address: { county: "Sing District", country: "Laos", country_code: "la" },
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(InputForm, { onGenerate: vi.fn() }));
      });

      const locationInput = host.querySelector<HTMLInputElement>("#location-input");
      if (!locationInput) throw new Error("#location-input not found");

      await act(async () => {
        locationInput.focus();
        setInputValue(locationInput, "Sing");
        locationInput.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      // Default currency USD must not be overwritten to LAK on blur
      expect(getSelectedCurrencyCode(host)).toBe("USD");
      const limit1Calls = fetchSpy.mock.calls.filter(([u]) => String(u).includes("limit=1"));
      expect(limit1Calls).toHaveLength(0);
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("stale async lookup from an earlier selection cannot overwrite a newer selection", async () => {
    let resolveSlowFetch: ((res: Response) => void) | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("restcountries.com/v3.1/alpha/ZZ")) {
        return new Promise<Response>((resolve) => {
          resolveSlowFetch = resolve;
        });
      }
      if (url.includes("nominatim.openstreetmap.org")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                display_name: "Slowville, Nowhere",
                address: { city: "Slowville", country: "Nowhere", country_code: "zz" },
              },
              {
                display_name: "Singapore, Singapore",
                address: { city: "Singapore", country: "Singapore", country_code: "sg" },
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.resolve(new Response("[]", { status: 200 }));
    });

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(InputForm, { onGenerate: vi.fn() }));
      });

      const locationInput = host.querySelector<HTMLInputElement>("#location-input");
      if (!locationInput) throw new Error("#location-input not found");

      await act(async () => {
        locationInput.click();
        setInputValue(locationInput, "Slow");
      });
      await act(async () => {
        submitNominatimSearch(locationInput);
        await new Promise((r) => setTimeout(r, 20));
      });

      const slowBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Slowville, Nowhere"
      );
      if (!slowBtn) throw new Error("Slowville suggestion not found");

      // Click slow suggestion (starts RestCountries lookup for ZZ -> hangs)
      await act(async () => {
        slowBtn.click();
      });

      // Reopen suggestions and pick Singapore, Singapore (resolves SGD immediately via offline table)
      await act(async () => {
        locationInput.click();
      });
      const sgBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Singapore, Singapore"
      );
      if (!sgBtn) throw new Error("Singapore suggestion not found");
      await act(async () => {
        sgBtn.click();
      });
      expect(getSelectedCurrencyCode(host)).toBe("SGD");

      // Now the slow earlier lookup resolves with LAK — must be ignored!
      if (!resolveSlowFetch) throw new Error("Slow fetch resolver not captured");
      await act(async () => {
        resolveSlowFetch!(
          new Response(JSON.stringify([{ currencies: { LAK: { name: "Lao kip" } } }]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(getSelectedCurrencyCode(host)).toBe("SGD");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("S2: unsupported currency notice renders under Currency field (with aria-describedby), not under Location, and clears on Singapore", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("nominatim.openstreetmap.org")) {
        const q = new URL(url).searchParams.get("q") ?? "";
        if (q.toLowerCase().includes("mauritius")) {
          return new Response(
            JSON.stringify([
              {
                display_name: "Port Louis, Mauritius",
                address: { city: "Port Louis", country: "Mauritius", country_code: "mu" },
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (q.toLowerCase().includes("singapore")) {
          return new Response(
            JSON.stringify([
              {
                display_name: "Singapore, Singapore",
                address: { city: "Singapore", country: "Singapore", country_code: "sg" },
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    });

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(InputForm, { onGenerate: vi.fn() }));
      });

      const locationInput = host.querySelector<HTMLInputElement>("#location-input");
      if (!locationInput) throw new Error("#location-input not found");

      // Search & select Mauritius (MUR -> unsupported)
      await act(async () => {
        setInputValue(locationInput, "Mauritius");
      });
      await act(async () => {
        submitNominatimSearch(locationInput);
        await new Promise((r) => setTimeout(r, 20));
      });
      const muBtn = [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Port Louis, Mauritius")
      );
      if (!muBtn) throw new Error("Mauritius suggestion not found");
      await act(async () => muBtn.click());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      const currencyTrigger = host.querySelector<HTMLElement>('[role="combobox"]');
      expect(getSelectedCurrencyCode(host)).toBe("USD");

      // Notice must exist, be linked via aria-describedby on the currency combobox, and live in the Currency wrapper (NOT under Location)
      const notice = host.querySelector<HTMLElement>('[role="status"]');
      expect(notice).not.toBeNull();
      expect(notice?.textContent).toContain("MUR");
      expect(notice?.textContent).toContain("USD");

      const describedById = currencyTrigger?.getAttribute("aria-describedby");
      expect(describedById).toBeTruthy();
      expect(notice?.id).toBe(describedById);

      // Verify notice is inside the Currency field container and NOT inside LocationInput's container
      const locationContainer = locationInput.closest("div.relative.space-y-2");
      expect(locationContainer?.contains(notice)).toBe(false);
      const currencyFieldContainer = currencyTrigger?.closest("div.space-y-2");
      expect(currencyFieldContainer?.contains(notice)).toBe(true);

      // Now select Singapore -> currency becomes SGD and notice clears
      await act(async () => {
        setInputValue(locationInput, "Singapore");
      });
      await act(async () => {
        submitNominatimSearch(locationInput);
        await new Promise((r) => setTimeout(r, 20));
      });
      const sgBtn = [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Singapore, Singapore")
      );
      if (!sgBtn) throw new Error("Singapore suggestion not found");
      await act(async () => sgBtn.click());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      expect(getSelectedCurrencyCode(host)).toBe("SGD");
      expect(host.querySelector('[role="status"]')).toBeNull();
      expect(currencyTrigger?.getAttribute("aria-describedby")).toBeNull();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("never overrides a manually chosen currency, even after selecting a new suggestion", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(InputForm, { onGenerate: vi.fn() }));
      });

      const locationInput = host.querySelector<HTMLInputElement>("#location-input");
      if (!locationInput) throw new Error("#location-input not found");

      // Step 1: pick default suggestion "Osaka, Japan" -> auto-detects JPY
      await act(async () => {
        locationInput.click();
      });
      const osakaBtn = [...host.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Osaka, Japan"
      );
      if (!osakaBtn) throw new Error("Osaka suggestion not found");
      await act(async () => osakaBtn.click());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(getSelectedCurrencyCode(host)).toBe("JPY");

      // Step 2: user manually selects EUR in the Currency combobox
      const currencyTrigger = host.querySelector<HTMLElement>('[role="combobox"]');
      if (!currencyTrigger) throw new Error("Currency combobox not found");
      await act(async () => {
        currencyTrigger.focus();
        currencyTrigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
        );
      });
      const eurOption = [...document.body.querySelectorAll('[role="option"]')].find((el) =>
        el.textContent?.startsWith("EUR")
      ) as HTMLElement | undefined;
      if (!eurOption) throw new Error("EUR option not found");
      await act(async () => {
        eurOption.click();
      });
      expect(getSelectedCurrencyCode(host)).toBe("EUR");

      // Step 3: clear location and pick "Mumbai, India" -> must NOT override manual EUR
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
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(getSelectedCurrencyCode(host)).toBe("EUR");
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  it("S2 (ZH): renders localized Chinese notice under Currency and clears when user manually picks a currency", async () => {
    mockLanguage = "zh";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("nominatim.openstreetmap.org")) {
        return new Response(
          JSON.stringify([
            {
              display_name: "路易港, 毛里求斯",
              address: { city: "路易港", country: "毛里求斯", country_code: "mu" },
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    });

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(InputForm, { onGenerate: vi.fn() }));
      });

      const locationInput = host.querySelector<HTMLInputElement>("#location-input");
      if (!locationInput) throw new Error("#location-input not found");

      await act(async () => {
        setInputValue(locationInput, "毛里求斯");
      });
      await act(async () => {
        submitNominatimSearch(locationInput);
        await new Promise((r) => setTimeout(r, 20));
      });
      const muBtn = [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("路易港, 毛里求斯")
      );
      if (!muBtn) throw new Error("Mauritius ZH suggestion not found");
      await act(async () => muBtn.click());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });

      const currencyTrigger = host.querySelector<HTMLElement>('[role="combobox"]');
      const notice = host.querySelector<HTMLElement>('[role="status"]');
      expect(notice).not.toBeNull();
      expect(notice?.textContent).toBe(
        zh.locationInput.unsupportedCurrency
          .replace("{detected}", "MUR")
          .replace("{current}", "USD")
      );
      expect(currencyTrigger?.getAttribute("aria-describedby")).toBe(notice?.id);

      // Manually selecting EUR clears the unsupported notice
      if (!currencyTrigger) throw new Error("Currency combobox not found");
      await act(async () => {
        currencyTrigger.focus();
        currencyTrigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
        );
      });
      const eurOption = [...document.body.querySelectorAll('[role="option"]')].find((el) =>
        el.textContent?.startsWith("EUR")
      ) as HTMLElement | undefined;
      if (!eurOption) throw new Error("EUR option not found");
      await act(async () => eurOption.click());

      expect(getSelectedCurrencyCode(host)).toBe("EUR");
      expect(host.querySelector('[role="status"]')).toBeNull();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });
});
