import { CURRENCIES } from "@/types/menu";
import { ISO_COUNTRY_CURRENCY } from "@/config/countryCurrency.generated";

export type LocationSuggestion = {
  label: string;
  country?: string;
  countryCode?: string; // ISO 3166-1 alpha-2
};

const currencyCodes = new Set<string>(CURRENCIES.map((c) => c.code));
const countryCurrencyCache = new Map<string, string | null>();

// ============= Validation Constants =============
const MAX_LABEL_LENGTH = 200;
const MAX_FIELD_LENGTH = 100;
const API_TIMEOUT_MS = 5000;

// Safe characters for location strings (letters, numbers, spaces, common punctuation)
// Prevents prompt injection while allowing international characters
const SAFE_LOCATION_PATTERN = /^[\p{L}\p{N}\s,.\-()'\u2019]+$/u;

// Currency code must be exactly 3 uppercase letters
const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

// ============= Validation Functions =============

/**
 * Sanitizes a string by limiting length and removing unsafe characters
 */
function sanitizeString(str: unknown, maxLength: number = MAX_FIELD_LENGTH): string {
  if (typeof str !== "string") return "";
  // Trim and limit length
  const trimmed = str.trim().substring(0, maxLength);
  // Remove any control characters (intentional control-char strip for safety)
  // eslint-disable-next-line no-control-regex
  return trimmed.replace(/[\u0000-\u001F\u007F]/g, "");
}

/**
 * Validates if a location string is safe for use
 */
function isValidLocationString(str: string): boolean {
  if (!str || str.length === 0 || str.length > MAX_LABEL_LENGTH) return false;
  return SAFE_LOCATION_PATTERN.test(str);
}

/**
 * Validates and extracts location data from a Nominatim API response item
 */
function validateNominatimItem(item: unknown): {
  label: string;
  country?: string;
  countryCode?: string;
} | null {
  if (!item || typeof item !== "object") return null;

  const obj = item as Record<string, unknown>;
  const address = obj.address as Record<string, unknown> | undefined;

  // Extract and sanitize fields
  const displayName = sanitizeString(obj.display_name, MAX_LABEL_LENGTH);
  const city = sanitizeString(
    address?.city ||
      address?.town ||
      address?.village ||
      address?.municipality ||
      address?.county ||
      address?.state
  );
  const country = sanitizeString(address?.country);

  // Nominatim often returns "country_code": "cn" for Hong Kong (CN-HK) because it's a SAR.
  // Prefer ISO3166-2 subdivision codes when present to map to the correct alpha-2 code.
  const rawCountryCode = sanitizeString(address?.country_code, 2);
  let countryCode = rawCountryCode ? rawCountryCode.toUpperCase() : undefined;

  const isoSubdivisionValues = address
    ? Object.keys(address)
        .filter((k) => k.startsWith("ISO3166-2"))
        .map((k) => sanitizeString((address as Record<string, unknown>)[k], 16).toUpperCase())
        .filter(Boolean)
    : [];

  if (countryCode === "CN") {
    if (isoSubdivisionValues.includes("CN-HK")) countryCode = "HK";
    if (isoSubdivisionValues.includes("CN-MO")) countryCode = "MO";
  }

  // Build label
  let label = "";
  if (city && country) {
    label = `${city}, ${country}`;
  } else if (country) {
    label = country;
  } else if (displayName) {
    const parts = displayName
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    label = parts.slice(0, 2).join(", ") || displayName;
  }

  // Validate the final label
  if (!label) return null;

  // Apply safety check - if label contains unsafe characters, sanitize further
  if (!isValidLocationString(label)) {
    // Remove any characters that aren't in our safe pattern
    label = label.replace(/[^\p{L}\p{N}\s,.\-()'\u2019]/gu, "").trim();
    if (!label) return null;
  }

  // Validate country code format (should be 2 letters)
  const validCountryCode = countryCode && /^[A-Z]{2}$/.test(countryCode) ? countryCode : undefined;

  return {
    label: label.substring(0, MAX_LABEL_LENGTH),
    country: country && isValidLocationString(country) ? country : undefined,
    countryCode: validCountryCode,
  };
}

/**
 * Validates currency code from RestCountries API response
 */
function validateCurrencyResponse(data: unknown): string | null {
  if (!Array.isArray(data) || data.length === 0) return null;

  const first = data[0];
  if (!first || typeof first !== "object") return null;

  const currencies = (first as Record<string, unknown>).currencies;
  if (!currencies || typeof currencies !== "object") return null;

  const currencyKeys = Object.keys(currencies as object);
  if (currencyKeys.length === 0) return null;

  const currencyCode = currencyKeys[0];

  // Validate currency code format
  if (typeof currencyCode !== "string") return null;

  const normalized = currencyCode.toUpperCase();
  if (!CURRENCY_CODE_PATTERN.test(normalized)) {
    console.warn(`[locationCurrency] Invalid currency code format: ${currencyCode}`);
    return null;
  }

  return normalized;
}

/**
 * Creates a fetch with timeout that composes an optional caller AbortSignal.
 *
 * Uses a manual AbortController combiner rather than AbortSignal.any() so it
 * works across all target browsers (including Safari < 17.4) and test runtimes,
 * and cleans up both the timeout and abort listener in finally.
 */
async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = API_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    controller.abort(externalSignal.reason);
  }

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

// ============= Exported Functions =============

export async function searchLocationSuggestions(
  query: string,
  opts?: { limit?: number; signal?: AbortSignal; language?: string }
): Promise<LocationSuggestion[]> {
  const q = query.trim();
  if (!q || q.length > 200) return [];

  const limit = Math.min(opts?.limit ?? 6, 10); // Cap at 10 results

  // Map language code to Accept-Language header
  const acceptLang = opts?.language === "zh" ? "zh-CN" : "en";

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "json");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("q", q);

  try {
    const res = await fetchWithTimeout(
      url.toString(),
      {
        signal: opts?.signal,
        headers: { "Accept-Language": acceptLang },
      },
      API_TIMEOUT_MS
    );

    if (!res.ok) {
      console.warn(`[locationCurrency] Nominatim API returned ${res.status}`);
      return [];
    }

    const data = await res.json();

    // Validate response is an array
    if (!Array.isArray(data)) {
      console.warn("[locationCurrency] Nominatim returned non-array response");
      return [];
    }

    // Validate and transform each item
    const results: LocationSuggestion[] = [];
    for (const item of data) {
      const validated = validateNominatimItem(item);
      if (validated) {
        results.push(validated);
      }
    }

    return results;
  } catch (error) {
    if ((error as Error).name === "AbortError") {
      console.warn("[locationCurrency] Nominatim request timed out or aborted");
    } else {
      console.warn("[locationCurrency] Nominatim request failed:", error);
    }
    return [];
  }
}

export async function getCurrencyForCountry(input: {
  countryCode?: string;
  countryName?: string;
}): Promise<string | null> {
  const code = input.countryCode?.trim().toUpperCase();

  // Validate country code format before making request
  if (code && !/^[A-Z]{2,3}$/.test(code)) {
    console.warn(`[locationCurrency] Invalid country code format: ${code}`);
    return null;
  }

  // Prefer offline ISO 3166-1 alpha-2 table first (no network dependency).
  // Fall back to RestCountries only for codes absent from the offline table.
  if (code) {
    const offlineCurrency = ISO_COUNTRY_CURRENCY[code];
    if (offlineCurrency) return offlineCurrency;

    if (countryCurrencyCache.has(code)) return countryCurrencyCache.get(code) ?? null;

    try {
      const res = await fetchWithTimeout(
        `https://restcountries.com/v3.1/alpha/${encodeURIComponent(code)}`,
        {},
        API_TIMEOUT_MS
      );

      if (!res.ok) {
        console.warn(
          `[locationCurrency] RestCountries API returned ${res.status} for code ${code}`
        );
        // Only cache definitive 404 negatives; transient 5xx/429 errors must be retryable.
        if (res.status === 404) {
          countryCurrencyCache.set(code, null);
        }
        return null;
      }

      const data = await res.json();
      const currency = validateCurrencyResponse(data);

      countryCurrencyCache.set(code, currency);
      return currency;
    } catch (error) {
      console.warn(`[locationCurrency] RestCountries request failed for code ${code}:`, error);
      // Never cache transient network/timeout errors.
      return null;
    }
  }

  // Fallback: country name lookup
  const name = input.countryName?.trim();
  if (!name || name.length > 100) return null;

  // Validate name doesn't contain suspicious characters
  if (!isValidLocationString(name)) {
    console.warn(`[locationCurrency] Invalid country name format: ${name}`);
    return null;
  }

  const cacheKey = `name:${name.toLowerCase()}`;
  if (countryCurrencyCache.has(cacheKey)) return countryCurrencyCache.get(cacheKey) ?? null;

  try {
    const res = await fetchWithTimeout(
      `https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fullText=true`,
      {},
      API_TIMEOUT_MS
    );

    if (!res.ok) {
      console.warn(`[locationCurrency] RestCountries API returned ${res.status} for name ${name}`);
      // Only cache definitive 404 negatives; transient 5xx/429 errors must be retryable.
      if (res.status === 404) {
        countryCurrencyCache.set(cacheKey, null);
      }
      return null;
    }

    const data = await res.json();
    const currency = validateCurrencyResponse(data);

    countryCurrencyCache.set(cacheKey, currency);
    return currency;
  } catch (error) {
    console.warn(`[locationCurrency] RestCountries request failed for name ${name}:`, error);
    // Never cache transient network/timeout errors.
    return null;
  }
}

export function isSupportedCurrency(code: string): boolean {
  return currencyCodes.has(code);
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
