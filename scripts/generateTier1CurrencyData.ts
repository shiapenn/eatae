/**
 * Tier 1 currency coverage & FX data generator.
 *
 * Sources:
 * - FX reference rates: ExchangeRate-API Open Access (`https://open.er-api.com/v6/latest/USD`),
 *   snapshot dated `Wed, 09 Dec 2026 00:02:32 +0000` (saved in evidence/P7/open-er-api-2026-12-09.json).
 * - Official fixed-peg classifications: IMF Annual Report on Exchange Arrangements and
 *   Exchange Restrictions (AREAER) & respective central banks:
 *     - USD pegs: AWG (1.79/USD, Centrale Bank van Aruba), BMD (1:1, Bermuda Monetary Authority),
 *       DJF (177.721/USD, Banque Centrale de Djibouti), KYD (0.8333/USD, CIMA),
 *       XCD (2.70/USD, Eastern Caribbean Central Bank), XCG (1.79/USD, CBCS — replaced ANG 2025-03-31).
 *     - EUR pegs: CVE (110.265/EUR, Banco de Cabo Verde), KMF (491.96775/EUR, Banque Centrale des Comores),
 *       STN (24.50/EUR, Banco Central de São Tomé e Príncipe), XPF (119.33174/EUR, IEOM).
 *     - GBP pegs: FKP (1:1, Falkland Islands Govt), GIP (1:1, Govt of Gibraltar), SHP (1:1, Govt of St Helena).
 * - Currency names, symbols, and EN/ZH region names: Node ICU/CLDR (`Intl.DisplayNames`, `Intl.NumberFormat`).
 *
 * Derivation rule (reverse-engineered from src/config/budgetLimits.ts USD_BASELINE_DEFAULT = 20, max = 10_000):
 *   - default = roundNice(20 * unitsPerUsd)
 *   - max     = roundNice(10_000 * unitsPerUsd)
 *   - min     = Math.max(1, roundNice(1 * unitsPerUsd))
 * where roundNice(x) rounds x to the nearest clean 1 / 1.5 / 2 / 2.5 / 3 / 4 / 5 / 6 / 8 × 10^k value.
 *
 * Usage:
 *   bunx tsx scripts/generateTier1CurrencyData.ts --rates-file /path/to/open-er-api.json
 *   bunx tsx scripts/generateTier1CurrencyData.ts  (fetches live from open.er-api.com)
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ISO_COUNTRY_CURRENCY } from "../src/config/countryCurrency.generated";
import { CURRENCY_BUDGET_CONFIG, USD_BASELINE_DEFAULT } from "../src/config/budgetLimits";

export const RATES_SOURCE_URL = "https://open.er-api.com/v6/latest/USD";
export const CLIENT_OUTPUT_PATH = resolve("src/config/tier1Currencies.generated.ts");
export const SERVER_OUTPUT_PATH = resolve(
  "supabase/functions/generate-menu/currency-coverage.generated.ts"
);

export const TIER1_DEFINITIONS: ReadonlyArray<{ code: string; pegNote: string }> = [
  { code: "RUB", pegNote: "Tier 1 explicit (Russia; floating)" },
  { code: "GEL", pegNote: "Tier 1 explicit (Georgia; floating)" },
  { code: "AMD", pegNote: "Tier 1 explicit (Armenia; floating)" },
  { code: "AZN", pegNote: "Tier 1 explicit (Azerbaijan; managed peg ~1.70/USD)" },
  { code: "AWG", pegNote: "IMF AREAER USD peg (1.79 AWG = 1 USD, Centrale Bank van Aruba)" },
  { code: "BMD", pegNote: "IMF AREAER USD peg (1.00 BMD = 1 USD, Bermuda Monetary Authority)" },
  { code: "DJF", pegNote: "IMF AREAER USD currency board (177.721 DJF = 1 USD, BCD)" },
  { code: "KYD", pegNote: "IMF AREAER USD peg (0.8333 KYD = 1 USD, CIMA)" },
  { code: "XCD", pegNote: "IMF AREAER USD currency board (2.70 XCD = 1 USD, ECCB)" },
  { code: "XCG", pegNote: "IMF AREAER USD peg (1.79 XCG = 1 USD, CBCS; replaced ANG 2025-03-31)" },
  { code: "CVE", pegNote: "IMF AREAER EUR peg (110.265 CVE = 1 EUR, Banco de Cabo Verde)" },
  {
    code: "KMF",
    pegNote: "IMF AREAER EUR peg (491.96775 KMF = 1 EUR, Banque Centrale des Comores)",
  },
  { code: "STN", pegNote: "IMF AREAER EUR peg (24.50 STN = 1 EUR, BCSTP)" },
  { code: "XPF", pegNote: "IMF AREAER EUR peg (119.33174 XPF = 1 EUR, IEOM)" },
  { code: "FKP", pegNote: "GBP 1:1 parity peg (Falkland Islands Pound)" },
  { code: "GIP", pegNote: "GBP 1:1 parity peg (Gibraltar Pound)" },
  { code: "SHP", pegNote: "GBP 1:1 currency board peg (Saint Helena Pound)" },
];

export const UNSUPPORTED_CURRENCIES: Readonly<Record<string, string>> = Object.freeze({
  BIF: "Tier 2: floating currency without official USD/EUR/GBP peg (Burundi)",
  ERN: "Tier 2: non-convertible official peg with wide parallel market; no independent IMF AREAER market rate (Eritrea)",
  GMD: "Tier 2: floating currency without official USD/EUR/GBP peg (Gambia)",
  GNF: "Tier 2: floating currency without official USD/EUR/GBP peg (Guinea)",
  LRD: "Tier 2: floating currency without official USD/EUR/GBP peg (Liberia)",
  MGA: "Tier 2: floating currency without official USD/EUR/GBP peg (Madagascar)",
  MRU: "Tier 2: floating currency without official USD/EUR/GBP peg (Mauritania)",
  MUR: "Tier 2: floating currency without official USD/EUR/GBP peg (Mauritius)",
  MWK: "Tier 2: floating currency without official USD/EUR/GBP peg (Malawi)",
  SBD: "Tier 2: basket-pegged currency, not fixed to USD/EUR/GBP (Solomon Islands)",
  SCR: "Tier 2: floating currency without official USD/EUR/GBP peg (Seychelles)",
  SLE: "Tier 2: floating currency without official USD/EUR/GBP peg (Sierra Leone)",
  SOS: "Tier 2: floating currency without official USD/EUR/GBP peg (Somalia)",
  SSP: "Tier 2: floating currency without official USD/EUR/GBP peg (South Sudan)",
  SZL: "Tier 2: pegged 1:1 to ZAR (South African Rand), not USD/EUR/GBP (Eswatini)",
});

// Major Tier 1 city aliases (supplementing ICU/CLDR region names)
const TIER1_CITY_ALIASES: Record<string, string> = {
  moscow: "RUB",
  "saint petersburg": "RUB",
  "st. petersburg": "RUB",
  "st petersburg": "RUB",
  莫斯科: "RUB",
  圣彼得堡: "RUB",
  tbilisi: "GEL",
  第比利斯: "GEL",
  yerevan: "AMD",
  埃里温: "AMD",
  baku: "AZN",
  巴库: "AZN",
};

const NICE_MANTISSAS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

export function roundNice(value: number): number {
  if (value <= 1) return 1;
  const exp = Math.floor(Math.log10(value));
  const base = 10 ** exp;
  const norm = value / base;
  let best = NICE_MANTISSAS[0];
  let bestDiff = Math.abs(norm - best);
  for (const m of NICE_MANTISSAS) {
    const diff = Math.abs(norm - m);
    if (diff < bestDiff) {
      best = m;
      bestDiff = diff;
    }
  }
  return Math.round(best * base);
}

function getCurrencySymbol(code: string): string {
  try {
    const parts = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    const sym = parts.find((p) => p.type === "currency")?.value?.trim();
    return sym && sym.length > 0 ? sym : code;
  } catch {
    return code;
  }
}

function getCurrencyName(code: string): string {
  try {
    const dn = new Intl.DisplayNames(["en"], { type: "currency" });
    return dn.of(code) ?? code;
  } catch {
    return code;
  }
}

interface RatesPayload {
  provider?: string;
  time_last_update_utc: string;
  rates: Record<string, number>;
}

async function loadRates(ratesFile?: string): Promise<RatesPayload> {
  if (ratesFile) {
    return JSON.parse(readFileSync(ratesFile, "utf8")) as RatesPayload;
  }
  const res = await fetch(RATES_SOURCE_URL);
  if (!res.ok) throw new Error(`Failed to fetch ${RATES_SOURCE_URL}: HTTP ${res.status}`);
  return (await res.json()) as RatesPayload;
}

async function main() {
  const fileFlagIdx = process.argv.indexOf("--rates-file");
  const ratesFile = fileFlagIdx >= 0 ? process.argv[fileFlagIdx + 1] : undefined;
  const payload = await loadRates(ratesFile);
  const updatedAt = payload.time_last_update_utc;

  const tier1Codes = new Set(TIER1_DEFINITIONS.map((d) => d.code));
  const enRegions = new Intl.DisplayNames(["en"], { type: "region" });
  const zhRegions = new Intl.DisplayNames(["zh-Hans"], { type: "region" });

  // Build Tier 1 client currency entries & budget configs
  const tier1Currencies: Array<{ code: string; symbol: string; name: string }> = [];
  const tier1Budget: Record<string, { min: number; max: number; default: number }> = {};
  const tier1MaxBudget: Record<string, number> = {};

  for (const { code } of TIER1_DEFINITIONS) {
    const rate = payload.rates[code];
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      throw new Error(`Missing or invalid rate for Tier 1 currency ${code}`);
    }
    const min = Math.max(1, roundNice(1 * rate));
    const def = roundNice(USD_BASELINE_DEFAULT * rate);
    const max = roundNice(10_000 * rate);
    tier1Currencies.push({
      code,
      symbol: getCurrencySymbol(code),
      name: getCurrencyName(code),
    });
    tier1Budget[code] = { min, max, default: def };
    tier1MaxBudget[code] = max;
  }

  // Build EN + ZH country names map for all Tier 1 territories from ICU/CLDR
  const countryNamesMap: Record<string, string> = {};
  for (const [isoCode, cur] of Object.entries(ISO_COUNTRY_CURRENCY)) {
    if (!tier1Codes.has(cur)) continue;
    const enName = enRegions.of(isoCode)?.toLowerCase().trim();
    const zhName = zhRegions.of(isoCode)?.trim();
    if (enName && enName.length > 2) countryNamesMap[enName] = cur;
    if (zhName && zhName !== isoCode) countryNamesMap[zhName] = cur;
  }
  for (const [alias, cur] of Object.entries(TIER1_CITY_ALIASES)) {
    countryNamesMap[alias] = cur;
  }

  // Build dated FX table for ALL supported currencies (120 existing + 17 Tier 1 = 137)
  // For KPW (non-convertible, absent from open.er-api.com), derive from existing
  // CURRENCY_BUDGET_CONFIG.KPW.default / USD_BASELINE_DEFAULT (= 750).
  const allSupportedCodes = Array.from(
    new Set([...Object.keys(CURRENCY_BUDGET_CONFIG), ...TIER1_DEFINITIONS.map((d) => d.code)])
  ).sort();
  const generatedFx: Record<string, number> = {};
  for (const code of allSupportedCodes) {
    const r = payload.rates[code];
    if (typeof r === "number" && Number.isFinite(r) && r > 0) {
      generatedFx[code] = Number(r.toPrecision(4));
    } else if (code === "KPW") {
      generatedFx[code] = Math.round(CURRENCY_BUDGET_CONFIG.KPW.default / USD_BASELINE_DEFAULT);
    } else {
      throw new Error(`No FX rate available for supported currency ${code}`);
    }
  }

  const provenanceHeader = `/**
 * AUTO-GENERATED FILE — DO NOT EDIT BY HAND.
 * Generated by: \`bunx tsx scripts/generateTier1CurrencyData.ts\`
 *
 * Provenance:
 * - FX Source: ${RATES_SOURCE_URL} (ExchangeRate-API Open Access)
 * - Snapshot Date: ${updatedAt}
 * - Peg Citations: IMF AREAER & central banks (USD: AWG 1.79, BMD 1:1, DJF 177.721, KYD 0.8333,
 *   XCD 2.70, XCG 1.79; EUR: CVE 110.265, KMF 491.96775, STN 24.50, XPF 119.33174;
 *   GBP: FKP 1:1, GIP 1:1, SHP 1:1)
 * - Names/Symbols/Regions: Node ICU/CLDR (Intl.DisplayNames & Intl.NumberFormat)
 * - Budget Rule: default = roundNice(20 * rate), max = roundNice(10_000 * rate), min = max(1, roundNice(rate))
 * - Non-convertible fallback: KPW derived from CURRENCY_BUDGET_CONFIG.KPW.default / 20 (= 750)
 */`;

  const clientSrc = `${provenanceHeader}

import type { CurrencyBudgetConfig } from "./budgetLimits";

export const TIER1_CURRENCIES = ${JSON.stringify(tier1Currencies, null, 2)} as const;

export const TIER1_BUDGET_CONFIG: Readonly<Record<string, CurrencyBudgetConfig>> = Object.freeze(
  ${JSON.stringify(tier1Budget, null, 2)}
);

export const TIER1_COUNTRY_NAMES_MAP: Readonly<Record<string, string>> = Object.freeze(
  ${JSON.stringify(
    Object.fromEntries(Object.entries(countryNamesMap).sort(([a], [b]) => a.localeCompare(b))),
    null,
    2
  )}
);

export const UNSUPPORTED_CURRENCIES: Readonly<Record<string, string>> = Object.freeze(
  ${JSON.stringify(UNSUPPORTED_CURRENCIES, null, 2)}
);
`;

  const serverSrc = `${provenanceHeader}

export const TIER1_MAX_BUDGET: Readonly<Record<string, number>> = Object.freeze(
  ${JSON.stringify(tier1MaxBudget, null, 2)}
);

/**
 * Full dated FX reference rates (units per 1 USD) covering all ${allSupportedCodes.length} supported currencies.
 * Used by prompt-engineer.ts as fallback/complement to its pinned 2025-Q1 core entries.
 */
export const GENERATED_FX_UNITS_PER_USD: Readonly<Record<string, number>> = Object.freeze(
  ${JSON.stringify(generatedFx, null, 2)}
);
`;

  writeFileSync(CLIENT_OUTPUT_PATH, clientSrc, "utf8");
  writeFileSync(SERVER_OUTPUT_PATH, serverSrc, "utf8");
  console.log(
    `Generated ${tier1Currencies.length} Tier 1 currencies, ${Object.keys(countryNamesMap).length} EN/ZH location keys, ${Object.keys(UNSUPPORTED_CURRENCIES).length} Tier 2 unsupported entries, and ${allSupportedCodes.length} FX rates.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
