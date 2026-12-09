/**
 * ## Modification Guide
 * - **Adjust defaults**: Change USD_BASELINE_DEFAULT (currently $20) to shift all defaults.
 * - **Add currency**: Add an entry to CURRENCY_BUDGET_CONFIG with min, max, default.
 * - **PPP source**: Defaults are derived from $20 USD × PPP factor (rounded to local-friendly numbers).
 *
 * The `default` field is the pre-filled budget a user sees when they select a location.
 * It's based on ~$20 USD adjusted by Purchasing Power Parity.
 *
 * Keep max values in sync with supabase/functions/generate-menu/budget-limits.ts.
 * Keep currency list in sync with src/config/currencyDirectory.ts.
 */

import { TIER1_BUDGET_CONFIG } from "./tier1Currencies.generated";

export interface CurrencyBudgetConfig {
  /** Minimum allowed budget in this currency */
  min: number;
  /** Maximum allowed budget in this currency */
  max: number;
  /** Default pre-filled budget (≈ $20 USD PPP-adjusted) */
  default: number;
}

/** Baseline in USD that all defaults are derived from */
export const USD_BASELINE_DEFAULT = 20;

/**
 * Per-currency budget boundaries and PPP-adjusted defaults.
 *
 * PPP factor guide (relative to USD):
 *   factor < 1  → lower local prices   → default < $20
 *   factor > 1  → higher local prices  → default > $20
 *
 * Defaults are rounded to culturally natural numbers.
 */
export const CURRENCY_BUDGET_CONFIG: Record<string, CurrencyBudgetConfig> = {
  // ── Americas ──────────────────────────────────────────────
  USD: { min: 1, max: 10_000, default: 20 },
  CAD: { min: 1, max: 12_000, default: 25 },
  MXN: { min: 10, max: 150_000, default: 250 },
  BRL: { min: 5, max: 50_000, default: 100 },
  ARS: { min: 100, max: 10_000_000, default: 10_000 },
  CLP: { min: 500, max: 5_000_000, default: 15_000 },
  COP: { min: 1_000, max: 30_000_000, default: 80_000 },
  PEN: { min: 5, max: 30_000, default: 70 },
  GTQ: { min: 5, max: 60_000, default: 120 },
  HNL: { min: 10, max: 200_000, default: 300 },
  NIO: { min: 10, max: 300_000, default: 400 },
  CRC: { min: 500, max: 5_000_000, default: 8_000 },
  JMD: { min: 100, max: 1_000_000, default: 2_500 },
  TTD: { min: 5, max: 50_000, default: 100 },
  DOP: { min: 50, max: 500_000, default: 800 },
  UYU: { min: 50, max: 300_000, default: 700 },
  PYG: { min: 5_000, max: 50_000_000, default: 120_000 },
  BOB: { min: 5, max: 50_000, default: 120 },
  VES: { min: 10, max: 500_000, default: 600 },
  BZD: { min: 1, max: 15_000, default: 35 },
  BBD: { min: 1, max: 15_000, default: 35 },
  BSD: { min: 1, max: 10_000, default: 20 },
  CUP: { min: 10, max: 200_000, default: 500 },
  HTG: { min: 100, max: 1_000_000, default: 2_500 },
  GYD: { min: 100, max: 1_500_000, default: 4_000 },
  SRD: { min: 10, max: 300_000, default: 600 },

  // ── Europe ────────────────────────────────────────────────
  EUR: { min: 1, max: 10_000, default: 20 },
  GBP: { min: 1, max: 8_000, default: 18 },
  CHF: { min: 1, max: 12_000, default: 30 },
  SEK: { min: 10, max: 80_000, default: 250 },
  NOK: { min: 10, max: 80_000, default: 280 },
  DKK: { min: 10, max: 60_000, default: 150 },
  ISK: { min: 100, max: 1_500_000, default: 3_500 },
  PLN: { min: 5, max: 30_000, default: 70 },
  CZK: { min: 10, max: 200_000, default: 400 },
  HUF: { min: 500, max: 3_000_000, default: 6_000 },
  RON: { min: 5, max: 40_000, default: 80 },
  BGN: { min: 1, max: 15_000, default: 30 },
  RSD: { min: 100, max: 1_000_000, default: 2_000 },
  BAM: { min: 1, max: 15_000, default: 25 },
  ALL: { min: 100, max: 1_000_000, default: 2_000 },
  MKD: { min: 50, max: 500_000, default: 1_000 },
  MDL: { min: 10, max: 150_000, default: 300 },
  BYN: { min: 1, max: 25_000, default: 50 },
  UAH: { min: 50, max: 300_000, default: 700 },
  TRY: { min: 10, max: 250_000, default: 500 },

  // ── East Asia ─────────────────────────────────────────────
  CNY: { min: 5, max: 50_000, default: 100 },
  JPY: { min: 100, max: 1_500_000, default: 3_000 },
  KRW: { min: 1_000, max: 10_000_000, default: 25_000 },
  TWD: { min: 50, max: 200_000, default: 500 },
  HKD: { min: 5, max: 60_000, default: 150 },
  MOP: { min: 5, max: 60_000, default: 150 },
  MNT: { min: 1_000, max: 25_000_000, default: 50_000 },
  KPW: { min: 100, max: 5_000_000, default: 15_000 },

  // ── Southeast Asia ────────────────────────────────────────
  SGD: { min: 1, max: 12_000, default: 25 },
  THB: { min: 50, max: 250_000, default: 500 },
  VND: { min: 10_000, max: 50_000_000, default: 400_000 },
  IDR: { min: 10_000, max: 100_000_000, default: 300_000 },
  MYR: { min: 5, max: 30_000, default: 80 },
  PHP: { min: 50, max: 400_000, default: 1_000 },
  LAK: { min: 10_000, max: 100_000_000, default: 300_000 },
  KHR: { min: 1_000, max: 30_000_000, default: 60_000 },
  MMK: { min: 1_000, max: 15_000_000, default: 30_000 },
  BND: { min: 1, max: 12_000, default: 25 },

  // ── South Asia ────────────────────────────────────────────
  INR: { min: 50, max: 500_000, default: 1_500 },
  PKR: { min: 200, max: 2_000_000, default: 5_000 },
  BDT: { min: 100, max: 1_000_000, default: 2_000 },
  LKR: { min: 200, max: 2_000_000, default: 5_000 },
  NPR: { min: 100, max: 1_000_000, default: 2_500 },
  BTN: { min: 50, max: 500_000, default: 1_500 },
  MVR: { min: 10, max: 100_000, default: 250 },
  AFN: { min: 50, max: 500_000, default: 1_500 },

  // ── Middle East ───────────────────────────────────────────
  AED: { min: 5, max: 30_000, default: 75 },
  SAR: { min: 5, max: 30_000, default: 75 },
  ILS: { min: 5, max: 30_000, default: 70 },
  JOD: { min: 1, max: 5_000, default: 12 },
  QAR: { min: 5, max: 25_000, default: 60 },
  BHD: { min: 1, max: 3_000, default: 6 },
  KWD: { min: 1, max: 2_500, default: 5 },
  OMR: { min: 1, max: 3_000, default: 6 },
  LBP: { min: 100_000, max: 500_000_000, default: 1_500_000 },
  YER: { min: 500, max: 2_000_000, default: 5_000 },
  IQD: { min: 1_000, max: 10_000_000, default: 25_000 },
  SYP: { min: 5_000, max: 50_000_000, default: 200_000 },
  IRR: { min: 50_000, max: 500_000_000, default: 8_000_000 },

  // ── Africa ────────────────────────────────────────────────
  ZAR: { min: 20, max: 120_000, default: 350 },
  NGN: { min: 500, max: 5_000_000, default: 15_000 },
  KES: { min: 100, max: 1_000_000, default: 2_500 },
  EGP: { min: 50, max: 400_000, default: 800 },
  GHS: { min: 10, max: 100_000, default: 200 },
  ETB: { min: 50, max: 500_000, default: 1_000 },
  TZS: { min: 1_000, max: 20_000_000, default: 40_000 },
  UGX: { min: 2_000, max: 30_000_000, default: 60_000 },
  RWF: { min: 1_000, max: 10_000_000, default: 20_000 },
  XOF: { min: 500, max: 5_000_000, default: 10_000 },
  XAF: { min: 500, max: 5_000_000, default: 10_000 },
  MAD: { min: 10, max: 80_000, default: 150 },
  TND: { min: 5, max: 25_000, default: 50 },
  DZD: { min: 100, max: 1_000_000, default: 2_500 },
  ZMW: { min: 20, max: 200_000, default: 400 },
  ZWL: { min: 500, max: 5_000_000, default: 10_000 },
  LYD: { min: 5, max: 30_000, default: 80 },
  SDG: { min: 100, max: 5_000_000, default: 10_000 },
  BWP: { min: 10, max: 80_000, default: 200 },
  NAD: { min: 20, max: 120_000, default: 350 },
  MZN: { min: 100, max: 500_000, default: 1_000 },
  AOA: { min: 500, max: 5_000_000, default: 10_000 },
  CDF: { min: 5_000, max: 20_000_000, default: 40_000 },

  // ── Oceania ───────────────────────────────────────────────
  AUD: { min: 1, max: 12_000, default: 25 },
  NZD: { min: 1, max: 12_000, default: 25 },
  FJD: { min: 1, max: 15_000, default: 40 },
  PGK: { min: 5, max: 25_000, default: 60 },
  WST: { min: 5, max: 20_000, default: 50 },
  TOP: { min: 5, max: 15_000, default: 40 },
  VUV: { min: 500, max: 1_000_000, default: 2_000 },

  // ── Central Asia ──────────────────────────────────────────
  KZT: { min: 500, max: 3_000_000, default: 7_000 },
  UZS: { min: 10_000, max: 100_000_000, default: 200_000 },
  TJS: { min: 10, max: 80_000, default: 150 },
  KGS: { min: 50, max: 600_000, default: 1_200 },
  TMT: { min: 5, max: 25_000, default: 60 },

  // ── Tier 1 generated currencies (P7: RUB, GEL, AMD, AZN + official USD/EUR/GBP pegs) ──
  ...TIER1_BUDGET_CONFIG,
};

/**
 * Get budget config for a currency code.
 * Falls back to USD config for unknown currencies.
 */
export function getBudgetConfigForCurrency(currencyCode: string): CurrencyBudgetConfig {
  return CURRENCY_BUDGET_CONFIG[currencyCode] ?? CURRENCY_BUDGET_CONFIG.USD;
}
