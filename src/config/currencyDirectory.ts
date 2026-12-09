/**
 * ## Modification Guide
 * - **Add a country**: Add an entry to COUNTRY_CURRENCY_MAP with its ISO-4217 currency code.
 * - **Add a currency**: Add an entry to CURRENCY_BUDGET_CONFIG (in budgetLimits.ts)
 *   AND to CURRENCY_MAX_BUDGET (in supabase/functions/generate-menu/budget-limits.ts).
 * - **Update PPP**: Edit PPP_ADJUSTMENTS in supabase/functions/generate-menu/ppp-data.ts.
 * - **Data source**: PPP factors are based on World Bank 2024 estimates.
 *   Defaults are $20 USD × PPP factor, rounded to culturally natural numbers.
 *
 * This file is the SINGLE SOURCE OF TRUTH for country→currency resolution.
 * It is consumed by the client-side location→currency detection logic.
 * Keep it in sync with ppp-data.ts (PPP) and budgetLimits.ts (budget ranges).
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * Coverage checklist (every country that appears in ppp-data.ts MUST appear here):
 *   ✓ PPP_ADJUSTMENTS countries/cities
 *   ✓ COUNTRY_TO_REGION fallback countries
 *   ✓ Major cities with distinct PPP entries
 * ──────────────────────────────────────────────────────────────────────────────
 */

import { TIER1_COUNTRY_NAMES_MAP } from "./tier1Currencies.generated";

/**
 * Comprehensive country/territory → ISO-4217 currency code mapping.
 * Keys are lowercase. Includes common aliases, cities, and territories.
 *
 * Organised by region for easy scanning.
 */
export const COUNTRY_CURRENCY_MAP: Record<string, string> = {
  // ── Americas ──────────────────────────────────────────────────────────────
  // North America
  "united states": "USD",
  usa: "USD",
  us: "USD",
  america: "USD",
  "new york": "USD",
  "los angeles": "USD",
  "san francisco": "USD",
  chicago: "USD",
  boston: "USD",
  seattle: "USD",
  miami: "USD",
  canada: "CAD",
  toronto: "CAD",
  vancouver: "CAD",

  // Mexico
  mexico: "MXN",
  "mexico city": "MXN",

  // Central America
  guatemala: "GTQ",
  honduras: "HNL",
  "el salvador": "USD", // El Salvador uses USD
  nicaragua: "NIO",
  "costa rica": "CRC",
  panama: "USD", // Panama uses USD
  belize: "BZD",

  // Caribbean
  jamaica: "JMD",
  "trinidad and tobago": "TTD",
  trinidad: "TTD",
  tobago: "TTD",
  barbados: "BBD",
  bahamas: "BSD",
  cuba: "CUP",
  haiti: "HTG",
  "dominican republic": "DOP",
  "puerto rico": "USD",

  // South America
  brazil: "BRL",
  "sao paulo": "BRL",
  "rio de janeiro": "BRL",
  argentina: "ARS",
  "buenos aires": "ARS",
  chile: "CLP",
  santiago: "CLP",
  colombia: "COP",
  bogota: "COP",
  peru: "PEN",
  lima: "PEN",
  uruguay: "UYU",
  paraguay: "PYG",
  bolivia: "BOB",
  ecuador: "USD", // Ecuador uses USD
  venezuela: "VES",
  guyana: "GYD",
  suriname: "SRD",
  "french guiana": "EUR",

  // ── Europe ────────────────────────────────────────────────────────────────
  // Western Europe (EUR)
  france: "EUR",
  paris: "EUR",
  germany: "EUR",
  berlin: "EUR",
  munich: "EUR",
  italy: "EUR",
  rome: "EUR",
  milan: "EUR",
  spain: "EUR",
  madrid: "EUR",
  barcelona: "EUR",
  portugal: "EUR",
  lisbon: "EUR",
  netherlands: "EUR",
  amsterdam: "EUR",
  belgium: "EUR",
  brussels: "EUR",
  austria: "EUR",
  vienna: "EUR",
  ireland: "EUR",
  dublin: "EUR",
  luxembourg: "EUR",
  greece: "EUR",
  athens: "EUR",
  finland: "EUR",
  malta: "EUR",
  cyprus: "EUR",

  // Western Europe (non-EUR)
  "united kingdom": "GBP",
  uk: "GBP",
  london: "GBP",
  manchester: "GBP",
  switzerland: "CHF",
  zurich: "CHF",
  geneva: "CHF",
  sweden: "SEK",
  stockholm: "SEK",
  norway: "NOK",
  oslo: "NOK",
  denmark: "DKK",
  copenhagen: "DKK",
  iceland: "ISK",
  reykjavik: "ISK",

  // Central Europe
  poland: "PLN",
  warsaw: "PLN",
  "czech republic": "CZK",
  czechia: "CZK",
  prague: "CZK",
  hungary: "HUF",
  budapest: "HUF",
  slovakia: "EUR",
  slovenia: "EUR",
  croatia: "EUR", // Joined EUR 2023
  estonia: "EUR",
  latvia: "EUR",
  lithuania: "EUR",

  // Eastern Europe
  romania: "RON",
  bulgaria: "BGN",
  serbia: "RSD",
  bosnia: "BAM",
  albania: "ALL",
  montenegro: "EUR",
  "north macedonia": "MKD",
  macedonia: "MKD",
  moldova: "MDL",
  belarus: "BYN",
  kosovo: "EUR",
  ukraine: "UAH",
  kyiv: "UAH",

  // ── East Asia ─────────────────────────────────────────────────────────────
  china: "CNY",
  beijing: "CNY",
  shanghai: "CNY",
  guangzhou: "CNY",
  shenzhen: "CNY",
  chengdu: "CNY",
  hangzhou: "CNY",
  japan: "JPY",
  tokyo: "JPY",
  osaka: "JPY",
  "south korea": "KRW",
  korea: "KRW",
  seoul: "KRW",
  taiwan: "TWD",
  taipei: "TWD",
  "hong kong": "HKD",
  macau: "MOP",
  mongolia: "MNT",
  "north korea": "KPW",

  // ── Southeast Asia ────────────────────────────────────────────────────────
  singapore: "SGD",
  thailand: "THB",
  bangkok: "THB",
  vietnam: "VND",
  hanoi: "VND",
  "ho chi minh": "VND",
  indonesia: "IDR",
  jakarta: "IDR",
  malaysia: "MYR",
  "kuala lumpur": "MYR",
  philippines: "PHP",
  manila: "PHP",
  laos: "LAK",
  cambodia: "KHR",
  myanmar: "MMK",
  brunei: "BND",
  "timor-leste": "USD",
  "east timor": "USD",

  // ── South Asia ────────────────────────────────────────────────────────────
  india: "INR",
  mumbai: "INR",
  delhi: "INR",
  bangalore: "INR",
  pakistan: "PKR",
  karachi: "PKR",
  bangladesh: "BDT",
  dhaka: "BDT",
  "sri lanka": "LKR",
  nepal: "NPR",
  bhutan: "BTN",
  maldives: "MVR",
  afghanistan: "AFN",

  // ── Middle East ───────────────────────────────────────────────────────────
  dubai: "AED",
  uae: "AED",
  "saudi arabia": "SAR",
  riyadh: "SAR",
  israel: "ILS",
  "tel aviv": "ILS",
  jordan: "JOD",
  lebanon: "LBP",
  oman: "OMR",
  qatar: "QAR",
  bahrain: "BHD",
  kuwait: "KWD",
  yemen: "YER",
  iraq: "IQD",
  syria: "SYP",
  iran: "IRR",

  // ── Africa ────────────────────────────────────────────────────────────────
  // North Africa
  morocco: "MAD",
  tunisia: "TND",
  algeria: "DZD",
  libya: "LYD",
  sudan: "SDG",
  egypt: "EGP",
  cairo: "EGP",

  // Sub-Saharan Africa
  "south africa": "ZAR",
  johannesburg: "ZAR",
  "cape town": "ZAR",
  nigeria: "NGN",
  lagos: "NGN",
  kenya: "KES",
  nairobi: "KES",
  ghana: "GHS",
  ethiopia: "ETB",
  tanzania: "TZS",
  uganda: "UGX",
  rwanda: "RWF",
  senegal: "XOF",
  "ivory coast": "XOF",
  "cote d'ivoire": "XOF",
  cameroon: "XAF",
  zimbabwe: "ZWL",
  zambia: "ZMW",
  botswana: "BWP",
  namibia: "NAD",
  mozambique: "MZN",
  angola: "AOA",
  "democratic republic of congo": "CDF",
  drc: "CDF",
  congo: "XAF",

  // ── Oceania ───────────────────────────────────────────────────────────────
  australia: "AUD",
  sydney: "AUD",
  melbourne: "AUD",
  brisbane: "AUD",
  "new zealand": "NZD",
  auckland: "NZD",
  wellington: "NZD",
  fiji: "FJD",
  "papua new guinea": "PGK",
  samoa: "WST",
  tonga: "TOP",
  vanuatu: "VUV",

  // ── Central Asia ──────────────────────────────────────────────────────────
  kazakhstan: "KZT",
  uzbekistan: "UZS",
  turkmenistan: "TMT",
  kyrgyzstan: "KGS",
  tajikistan: "TJS",

  turkey: "TRY",
  istanbul: "TRY",
  ankara: "TRY",

  // ── Aliases / Meta ────────────────────────────────────────────────────────
  europe: "EUR",

  // ── Tier 1 generated EN/ZH country names & major cities (P7) ─────────────
  ...TIER1_COUNTRY_NAMES_MAP,
};

/**
 * Detect currency from a freeform location string.
 * Matches longest key first so "Hong Kong, China" → HKD (not CNY).
 */
export function detectCurrencyFromLocation(location: string): string | null {
  const lower = location.toLowerCase().trim();
  const sortedKeys = Object.keys(COUNTRY_CURRENCY_MAP).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (lower.includes(key)) {
      return COUNTRY_CURRENCY_MAP[key];
    }
  }
  return null;
}
