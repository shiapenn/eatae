import { CURRENCIES } from "@/types/menu";

export type LocationSuggestion = {
  label: string;
  country?: string;
  countryCode?: string; // ISO 3166-1 alpha-2
};

const currencyCodes = new Set<string>(CURRENCIES.map((c) => c.code));
const countryCurrencyCache = new Map<string, string | null>();

function buildLabel(address: any, displayName: string): string {
  const city =
    address?.city ||
    address?.town ||
    address?.village ||
    address?.municipality ||
    address?.county ||
    address?.state;
  const country = address?.country;

  if (city && country) return `${city}, ${country}`;
  if (country) return country;

  // Fallback to first couple parts of display_name
  const parts = String(displayName || "").split(",").map((p) => p.trim()).filter(Boolean);
  return parts.slice(0, 2).join(", ") || displayName || "";
}

export async function searchLocationSuggestions(
  query: string,
  opts?: { limit?: number; signal?: AbortSignal }
): Promise<LocationSuggestion[]> {
  const q = query.trim();
  if (!q) return [];

  const limit = opts?.limit ?? 6;

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "json");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("q", q);

  const res = await fetch(url.toString(), {
    signal: opts?.signal,
    headers: {
      "Accept-Language": "en",
    },
  });

  if (!res.ok) return [];
  const data = (await res.json()) as any[];

  return (data || [])
    .map((item) => {
      const address = item?.address;
      const label = buildLabel(address, item?.display_name);
      const country = address?.country;
      const countryCode = address?.country_code ? String(address.country_code).toUpperCase() : undefined;
      return {
        label,
        country,
        countryCode,
      } satisfies LocationSuggestion;
    })
    .filter((s) => Boolean(s.label));
}

export async function getCurrencyForCountry(input: {
  countryCode?: string;
  countryName?: string;
}): Promise<string | null> {
  const code = input.countryCode?.trim().toUpperCase();

  // Prefer alpha-2/alpha-3 endpoint.
  if (code) {
    if (countryCurrencyCache.has(code)) return countryCurrencyCache.get(code) ?? null;

    try {
      const res = await fetch(`https://restcountries.com/v3.1/alpha/${encodeURIComponent(code)}`);
      if (!res.ok) {
        countryCurrencyCache.set(code, null);
        return null;
      }

      const data = (await res.json()) as any[];
      const currencies = data?.[0]?.currencies;
      const currency = currencies ? (Object.keys(currencies)[0] as string | undefined) : undefined;
      const normalized = currency ? currency.toUpperCase() : null;

      countryCurrencyCache.set(code, normalized);
      return normalized;
    } catch {
      countryCurrencyCache.set(code, null);
      return null;
    }
  }

  // Fallback: country name lookup.
  const name = input.countryName?.trim();
  if (!name) return null;

  const cacheKey = `name:${name.toLowerCase()}`;
  if (countryCurrencyCache.has(cacheKey)) return countryCurrencyCache.get(cacheKey) ?? null;

  try {
    const res = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fullText=true`);
    if (!res.ok) {
      countryCurrencyCache.set(cacheKey, null);
      return null;
    }

    const data = (await res.json()) as any[];
    const currencies = data?.[0]?.currencies;
    const currency = currencies ? (Object.keys(currencies)[0] as string | undefined) : undefined;
    const normalized = currency ? currency.toUpperCase() : null;

    countryCurrencyCache.set(cacheKey, normalized);
    return normalized;
  } catch {
    countryCurrencyCache.set(cacheKey, null);
    return null;
  }
}

export async function detectSupportedCurrencyFromLocation(query: string): Promise<string | null> {
  const results = await searchLocationSuggestions(query, { limit: 1 });
  const first = results[0];
  if (!first) return null;

  const currency = await getCurrencyForCountry({
    countryCode: first.countryCode,
    countryName: first.country,
  });

  if (!currency) return null;
  if (!currencyCodes.has(currency)) return null;
  return currency;
}
