/**
 * ## Modification Guide
 * - **Adjust defaults**: Change USD_BASELINE_DEFAULT (currently $20) to shift all defaults.
 * - **Add currency**: Add an entry to CURRENCY_BUDGET_CONFIG with min, max, default.
 * - **PPP source**: Defaults are derived from $20 USD × PPP factor (rounded to local-friendly numbers).
 *
 * The `default` field is the pre-filled budget a user sees when they select a location.
 * It's based on ~$20 USD adjusted by Purchasing Power Parity.
 */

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

  // ── Europe ────────────────────────────────────────────────
  EUR: { min: 1, max: 10_000, default: 20 },
  GBP: { min: 1, max: 8_000, default: 18 },
  CHF: { min: 1, max: 12_000, default: 30 },
  SEK: { min: 10, max: 80_000, default: 250 },
  NOK: { min: 10, max: 80_000, default: 280 },
  DKK: { min: 10, max: 60_000, default: 150 },

  // ── East Asia ─────────────────────────────────────────────
  CNY: { min: 5, max: 50_000, default: 100 },
  JPY: { min: 100, max: 1_500_000, default: 3_000 },
  KRW: { min: 1_000, max: 10_000_000, default: 25_000 },
  TWD: { min: 50, max: 200_000, default: 500 },
  HKD: { min: 5, max: 60_000, default: 150 },

  // ── Southeast Asia ────────────────────────────────────────
  SGD: { min: 1, max: 12_000, default: 25 },
  THB: { min: 50, max: 250_000, default: 500 },
  VND: { min: 10_000, max: 50_000_000, default: 400_000 },
  IDR: { min: 10_000, max: 100_000_000, default: 300_000 },
  MYR: { min: 5, max: 30_000, default: 80 },
  PHP: { min: 50, max: 400_000, default: 1_000 },

  // ── South Asia ────────────────────────────────────────────
  INR: { min: 50, max: 500_000, default: 1_500 },

  // ── Middle East ───────────────────────────────────────────
  AED: { min: 5, max: 30_000, default: 75 },
  SAR: { min: 5, max: 30_000, default: 75 },

  // ── Africa ────────────────────────────────────────────────
  ZAR: { min: 20, max: 120_000, default: 350 },
};

/**
 * Get budget config for a currency code.
 * Falls back to USD config for unknown currencies.
 */
export function getBudgetConfigForCurrency(currencyCode: string): CurrencyBudgetConfig {
  return CURRENCY_BUDGET_CONFIG[currencyCode] ?? CURRENCY_BUDGET_CONFIG.USD;
}
