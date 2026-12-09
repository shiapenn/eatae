/**
 * ## Modification Guide
 * - **Add currency**: Add an entry with max value to CURRENCY_MAX_BUDGET.
 * - **Change global fallback**: Update FALLBACK_MAX below.
 *
 * This is the server-side validation counterpart of src/config/budgetLimits.ts.
 * Keep max values in sync between both files.
 * Keep currency list in sync with src/config/currencyDirectory.ts.
 */

import { TIER1_MAX_BUDGET } from "./currency-coverage.generated.ts";

/** Per-currency maximum budgets for Zod validation */
export const CURRENCY_MAX_BUDGET: Record<string, number> = {
  // ── Americas ──────────────────────────────────────────────
  USD: 10_000,
  CAD: 12_000,
  MXN: 150_000,
  BRL: 50_000,
  ARS: 10_000_000,
  CLP: 5_000_000,
  COP: 30_000_000,
  PEN: 30_000,
  GTQ: 60_000,
  HNL: 200_000,
  NIO: 300_000,
  CRC: 5_000_000,
  JMD: 1_000_000,
  TTD: 50_000,
  DOP: 500_000,
  UYU: 300_000,
  PYG: 50_000_000,
  BOB: 50_000,
  VES: 500_000,
  BZD: 15_000,
  BBD: 15_000,
  BSD: 10_000,
  CUP: 200_000,
  HTG: 1_000_000,
  GYD: 1_500_000,
  SRD: 300_000,

  // ── Europe ────────────────────────────────────────────────
  EUR: 10_000,
  GBP: 8_000,
  CHF: 12_000,
  SEK: 80_000,
  NOK: 80_000,
  DKK: 60_000,
  ISK: 1_500_000,
  PLN: 30_000,
  CZK: 200_000,
  HUF: 3_000_000,
  RON: 40_000,
  BGN: 15_000,
  RSD: 1_000_000,
  BAM: 15_000,
  ALL: 1_000_000,
  MKD: 500_000,
  MDL: 150_000,
  BYN: 25_000,
  UAH: 300_000,
  TRY: 250_000,

  // ── East Asia ─────────────────────────────────────────────
  CNY: 50_000,
  JPY: 1_500_000,
  KRW: 10_000_000,
  TWD: 200_000,
  HKD: 60_000,
  MOP: 60_000,
  MNT: 25_000_000,
  KPW: 5_000_000,

  // ── Southeast Asia ────────────────────────────────────────
  SGD: 12_000,
  THB: 250_000,
  VND: 50_000_000,
  IDR: 100_000_000,
  MYR: 30_000,
  PHP: 400_000,
  LAK: 100_000_000,
  KHR: 30_000_000,
  MMK: 15_000_000,
  BND: 12_000,

  // ── South Asia ────────────────────────────────────────────
  INR: 500_000,
  PKR: 2_000_000,
  BDT: 1_000_000,
  LKR: 2_000_000,
  NPR: 1_000_000,
  BTN: 500_000,
  MVR: 100_000,
  AFN: 500_000,

  // ── Middle East ───────────────────────────────────────────
  AED: 30_000,
  SAR: 30_000,
  ILS: 30_000,
  JOD: 5_000,
  QAR: 25_000,
  BHD: 3_000,
  KWD: 2_500,
  OMR: 3_000,
  LBP: 500_000_000,
  YER: 2_000_000,
  IQD: 10_000_000,
  SYP: 50_000_000,
  IRR: 500_000_000,

  // ── Africa ────────────────────────────────────────────────
  ZAR: 120_000,
  NGN: 5_000_000,
  KES: 1_000_000,
  EGP: 400_000,
  GHS: 100_000,
  ETB: 500_000,
  TZS: 20_000_000,
  UGX: 30_000_000,
  RWF: 10_000_000,
  XOF: 5_000_000,
  XAF: 5_000_000,
  MAD: 80_000,
  TND: 25_000,
  DZD: 1_000_000,
  ZMW: 200_000,
  ZWL: 5_000_000,
  LYD: 30_000,
  SDG: 5_000_000,
  BWP: 80_000,
  NAD: 120_000,
  MZN: 500_000,
  AOA: 5_000_000,
  CDF: 20_000_000,

  // ── Oceania ───────────────────────────────────────────────
  AUD: 12_000,
  NZD: 12_000,
  FJD: 15_000,
  PGK: 25_000,
  WST: 20_000,
  TOP: 15_000,
  VUV: 1_000_000,

  // ── Central Asia ──────────────────────────────────────────
  KZT: 3_000_000,
  UZS: 100_000_000,
  TJS: 80_000,
  KGS: 600_000,
  TMT: 25_000,

  // ── Tier 1 generated currencies (P7) ──────────────────────
  ...TIER1_MAX_BUDGET,
};

export const FALLBACK_MAX = 10_000_000;

export function getMaxBudgetForCurrency(currency: string): number {
  return CURRENCY_MAX_BUDGET[currency] ?? FALLBACK_MAX;
}
