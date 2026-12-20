/**
 * pricing-context.ts
 * PPP location matching, approximate FX conversion, budget reasonableness, and tier guidance.
 */

import { GENERATED_FX_UNITS_PER_USD } from "./currency-coverage.generated.ts";
import { PPP_ADJUSTMENTS, REGIONAL_PPP_FALLBACKS, COUNTRY_TO_REGION } from "./ppp-data.ts";

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesWordBoundary(text: string, key: string): boolean {
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(key)}(?:[^a-z0-9]|$)`);
  return pattern.test(text);
}

const REGION_PATTERNS: Array<[string, string]> = Object.entries({
  "latin america": "south_america",
  "south america": "south_america",
  "central america": "central_america",
  "middle east": "middle_east",
  caribbean: "caribbean",
  european: "central_europe",
  african: "sub_saharan_africa",
  europe: "central_europe",
  africa: "sub_saharan_africa",
  asian: "southeast_asia",
  asia: "southeast_asia",
  arab: "middle_east",
}).sort((a, b) => b[0].length - a[0].length);

function inferRegionFromLocation(location: string): string | null {
  for (const [pattern, region] of REGION_PATTERNS) {
    if (matchesWordBoundary(location, pattern)) return region;
  }
  return null;
}

const SORTED_PPP_ENTRIES: Array<[string, number]> = Object.entries(PPP_ADJUSTMENTS).sort(
  (a, b) => b[0].length - a[0].length
);

const SORTED_COUNTRY_REGION_ENTRIES: Array<[string, string]> = Object.entries(
  COUNTRY_TO_REGION
).sort((a, b) => b[0].length - a[0].length);

export function getPPPAdjustment(location: string): number {
  const normalized = location.toLowerCase().trim();
  if (!normalized) return 0.6;

  // Tier 1: Exact full-string match (PPP_ADJUSTMENTS first, then COUNTRY_TO_REGION)
  if (Object.prototype.hasOwnProperty.call(PPP_ADJUSTMENTS, normalized)) {
    return PPP_ADJUSTMENTS[normalized];
  }
  if (Object.prototype.hasOwnProperty.call(COUNTRY_TO_REGION, normalized)) {
    return REGIONAL_PPP_FALLBACKS[COUNTRY_TO_REGION[normalized]] || 0.6;
  }

  // Tier 2: Exact comma-separated segment match (city segment before country segment)
  const segments = normalized
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    if (Object.prototype.hasOwnProperty.call(PPP_ADJUSTMENTS, seg)) {
      return PPP_ADJUSTMENTS[seg];
    }
  }
  for (const seg of segments) {
    if (Object.prototype.hasOwnProperty.call(COUNTRY_TO_REGION, seg)) {
      return REGIONAL_PPP_FALLBACKS[COUNTRY_TO_REGION[seg]] || 0.6;
    }
  }

  // Tier 3: Word-boundary match within comma-separated segments (longest key wins;
  // ties prefer PPP_ADJUSTMENTS over COUNTRY_TO_REGION). No raw substring matching.
  let bestPppMatch: { len: number; value: number } | null = null;
  for (const seg of segments) {
    for (const [key, value] of SORTED_PPP_ENTRIES) {
      if (bestPppMatch && key.length <= bestPppMatch.len) break;
      if (matchesWordBoundary(seg, key)) {
        bestPppMatch = { len: key.length, value };
        break;
      }
    }
  }

  let bestRegionMatch: { len: number; value: number } | null = null;
  for (const seg of segments) {
    for (const [country, region] of SORTED_COUNTRY_REGION_ENTRIES) {
      if (bestRegionMatch && country.length <= bestRegionMatch.len) break;
      if (matchesWordBoundary(seg, country)) {
        bestRegionMatch = { len: country.length, value: REGIONAL_PPP_FALLBACKS[region] || 0.6 };
        break;
      }
    }
  }

  if (bestPppMatch && bestRegionMatch) {
    return bestRegionMatch.len > bestPppMatch.len ? bestRegionMatch.value : bestPppMatch.value;
  }
  if (bestPppMatch) return bestPppMatch.value;
  if (bestRegionMatch) return bestRegionMatch.value;

  // Tier 4: Broad region keyword inference (word-boundary only)
  const regionInference = inferRegionFromLocation(normalized);
  if (regionInference && REGIONAL_PPP_FALLBACKS[regionInference]) {
    return REGIONAL_PPP_FALLBACKS[regionInference];
  }

  return 0.6;
}

/**
 * Approximate nominal FX rates (local currency units per 1 USD) for budget-tier
 * classification only. Reference date: 2025-Q1 (static approximate reference table,
 * not live market quotes).
 *
 * Unmapped currencies explicitly fall back to `FALLBACK_UNITS_PER_USD` (1:1 USD).
 */
const APPROX_CURRENCY_UNITS_PER_USD: Record<string, number> = {
  // Dated 2026-12-09 generated rates covering all 137 supported currencies (Tier 1 + existing).
  ...GENERATED_FX_UNITS_PER_USD,

  // Pinned 2025-Q1 core reference entries (preserved verbatim from P1)
  // Americas
  USD: 1,
  CAD: 1.43,
  MXN: 20.5,
  BRL: 5.8,
  ARS: 1_050,
  CLP: 960,
  COP: 4_200,
  PEN: 3.7,

  // Europe
  EUR: 0.92,
  GBP: 0.79,
  CHF: 0.88,
  SEK: 10.6,
  NOK: 11.0,
  DKK: 6.9,
  ISK: 138,
  PLN: 4.0,
  CZK: 23.5,
  HUF: 380,
  RON: 4.6,
  TRY: 36,

  // East Asia
  CNY: 7.25,
  JPY: 150,
  KRW: 1_380,
  TWD: 32.8,
  HKD: 7.78,
  MOP: 8.0,

  // Southeast Asia
  SGD: 1.34,
  THB: 34,
  VND: 25_400,
  IDR: 16_200,
  MYR: 4.45,
  PHP: 58,

  // South Asia
  INR: 85,
  PKR: 279,
  BDT: 121,
  LKR: 295,
  NPR: 136,

  // Middle East
  AED: 3.67,
  SAR: 3.75,
  ILS: 3.65,
  QAR: 3.64,
  KWD: 0.31,

  // Africa
  ZAR: 18.5,
  NGN: 1_550,
  KES: 129,
  EGP: 50,
  MAD: 10,

  // Oceania
  AUD: 1.58,
  NZD: 1.74,
};

/** Explicit fallback rate for currencies not in APPROX_CURRENCY_UNITS_PER_USD (1:1 USD). */
const FALLBACK_UNITS_PER_USD = 1;

function convertToUsd(amount: number, currency: string): number {
  const normalized = currency.trim().toUpperCase();
  const unitsPerUsd = APPROX_CURRENCY_UNITS_PER_USD[normalized] ?? FALLBACK_UNITS_PER_USD;
  return amount / unitsPerUsd;
}

export function validateBudgetReasonableness(
  budgetPerPerson: number,
  location: string,
  currency: string
): {
  isReasonable: boolean;
  equivalentUSD: number;
  guidance: string;
} {
  const pppFactor = getPPPAdjustment(location);
  const budgetUsd = convertToUsd(budgetPerPerson, currency);
  const usdEquivalent = budgetUsd / pppFactor;

  if (usdEquivalent < 5) {
    return {
      isReasonable: false,
      equivalentUSD: usdEquivalent,
      guidance:
        "⚠️ Budget may be too low for quality meal preparation. Consider increasing budget or reducing guest count.",
    };
  }

  if (usdEquivalent > 500) {
    return {
      isReasonable: true,
      equivalentUSD: usdEquivalent,
      guidance: "Ultra-luxury tier - exceptional and rare ingredients fully justified by budget.",
    };
  }

  return {
    isReasonable: true,
    equivalentUSD: usdEquivalent,
    guidance: "Budget is reasonable for location and expected quality level.",
  };
}

export interface BudgetTier {
  tier: "economy" | "standard" | "premium" | "luxury" | "ultra_luxury";
  guidance: string;
  priceGuidance: string;
}

export function getBudgetTier(
  budgetPerPerson: number,
  location: string,
  currency: string
): BudgetTier {
  // Convert local currency to USD before applying location PPP factor
  const pppFactor = getPPPAdjustment(location);
  const budgetUsd = convertToUsd(budgetPerPerson, currency);
  const usdEquivalent = budgetUsd / pppFactor;

  // Classify based on USD-equivalent purchasing power
  // This ensures consistent quality expectations across locations
  if (usdEquivalent < 30) {
    return {
      tier: "economy",
      guidance:
        "Focus on seasonal abundance and culinary technique. Maximize value through smart sourcing and minimal waste. Local market ingredients at their peak.",
      priceGuidance: `Use honest the local market rates. Budget: ${budgetPerPerson} ${currency}/person = ~$${usdEquivalent.toFixed(0)} USD equivalent. Never inflate prices—add portions or courses if budget allows.`,
    };
  } else if (usdEquivalent < 75) {
    return {
      tier: "standard",
      guidance:
        "Elevated everyday dining. Source quality-grade local ingredients with attention to provenance.",
      priceGuidance: `Quality-tier ingredients at accurate local prices. Budget: ${budgetPerPerson} ${currency}/person = ~$${usdEquivalent.toFixed(0)} USD equivalent. Price differences must reflect quality, not targets.`,
    };
  } else if (usdEquivalent < 150) {
    return {
      tier: "premium",
      guidance:
        "Culinary ambition realized. Invest in superior ingredients and refined technique. Pursue excellence within this generous budget.",
      priceGuidance: `Premium sourcing at true the local market rates. Budget: ${budgetPerPerson} ${currency}/person = ~$${usdEquivalent.toFixed(0)} USD equivalent. Quality upgrades justified, not price inflation.`,
    };
  } else if (usdEquivalent < 300) {
    return {
      tier: "luxury",
      guidance:
        "Exceptional ingredients and technical mastery. Rare proteins, aged products, and artisanal sourcing fully justified.",
      priceGuidance: `Luxury ingredients at market rates. Budget: ${budgetPerPerson} ${currency}/person = ~$${usdEquivalent.toFixed(0)} USD equivalent. Every premium cost justified by rarity or craftsmanship.`,
    };
  } else {
    return {
      tier: "ultra_luxury",
      guidance:
        "Once-in-a-lifetime dining. World-class ingredients, extensive prep investment, and culinary artistry without compromise.",
      priceGuidance: `Exceptional sourcing fully supported. Budget: ${budgetPerPerson} ${currency}/person = ~$${usdEquivalent.toFixed(0)} USD equivalent. Every cost justified by provenance, rarity, or labor.`,
    };
  }
}
