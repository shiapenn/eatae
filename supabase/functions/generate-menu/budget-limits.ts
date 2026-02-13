/**
 * ## Modification Guide
 * - **Add currency**: Add an entry with { min, max } to CURRENCY_MAX_BUDGET.
 * - **Change global fallback**: Update FALLBACK_MAX below.
 *
 * This is the server-side validation counterpart of src/config/budgetLimits.ts.
 * Keep max values in sync between both files.
 */

/** Per-currency maximum budgets for Zod validation */
export const CURRENCY_MAX_BUDGET: Record<string, number> = {
  USD: 10_000,
  CAD: 12_000,
  EUR: 10_000,
  GBP: 8_000,
  CHF: 12_000,
  SEK: 80_000,
  NOK: 80_000,
  DKK: 60_000,
  CNY: 50_000,
  JPY: 1_500_000,
  KRW: 10_000_000,
  TWD: 200_000,
  HKD: 60_000,
  SGD: 12_000,
  THB: 250_000,
  VND: 50_000_000,
  IDR: 100_000_000,
  MYR: 30_000,
  PHP: 400_000,
  INR: 500_000,
  AED: 30_000,
  SAR: 30_000,
  ZAR: 120_000,
  MXN: 150_000,
  BRL: 50_000,
  ARS: 10_000_000,
  CLP: 5_000_000,
  COP: 30_000_000,
  PEN: 30_000,
};

export const FALLBACK_MAX = 10_000_000;

export function getMaxBudgetForCurrency(currency: string): number {
  return CURRENCY_MAX_BUDGET[currency] ?? FALLBACK_MAX;
}
