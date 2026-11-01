/**
 * ## Modification Guide
 * Design tweak: none here; this module only formats values for the active language.
 * Logic swap: all formatting uses the built-in Intl APIs; swap the locale map in `intlLocale`
 *   when adding a language.
 * Data source: plan prices/currency come from `TIER_CONFIGS` (src/types/subscription.ts) and
 *   limits from `USAGE_LIMITS` (src/config/usageLimits.ts); copy templates use `{{name}}`
 *   or `{name}` placeholders from the locale files, so numbers never live in translations.
 */
import { Fragment, type ReactNode } from "react";
import type { SiteLanguage } from "@/i18n/types";

/** BCP-47 tag used by Intl for each site language. */
export function intlLocale(language: SiteLanguage | string): string {
  return language === "zh" ? "zh-CN" : "en-US";
}

/** Copy placeholders: `{{name}}` or the settings-schema form `{name}`. */
const PLACEHOLDER = /\{\{(\w+)\}\}|\{(\w+)\}/g;

/** Replace placeholders; unknown placeholders stay visible so gaps are noticed. */
export function fillCopy(template: string, values: Record<string, string | number>): string {
  return template.replace(PLACEHOLDER, (match, double?: string, single?: string) => {
    const key = (double ?? single) as string;
    return key in values ? String(values[key]) : match;
  });
}

/** Like fillCopy, but placeholders may be React nodes (e.g. <strong>). */
export function renderCopy(template: string, values: Record<string, ReactNode>): ReactNode[] {
  return template.split(/(\{\{\w+\}\}|\{\w+\})/g).map((part, index) => {
    const match = /^(?:\{\{(\w+)\}\}|\{(\w+)\})$/.exec(part);
    const key = match?.[1] ?? match?.[2];
    return <Fragment key={index}>{key && key in values ? values[key] : part}</Fragment>;
  });
}

export function formatMoney(amount: number, currency: string, language: string): string {
  // Whole amounts show no cents ($79), others show two decimals ($7.99).
  const digits = Number.isInteger(amount) ? 0 : 2;
  return new Intl.NumberFormat(intlLocale(language), {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

/** Calendar-only values such as a dining date ("2026-12-01"); shown without timezone shift. */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The single app-wide date formatter. Two styles only:
 *   "date"     → "December 1, 2026" / "2026年12月1日"
 *   "datetime" → "December 1, 2026, 2:46 PM" / "2026年12月1日 14:46"
 * Legacy "long"/"short" arguments map to "date".
 */
export function formatDate(
  iso: string | Date | null | undefined,
  language: string,
  style: "date" | "datetime" | "long" | "short" = "date"
): string | null {
  if (!iso) return null;
  const dateOnly = typeof iso === "string" && DATE_ONLY.test(iso);
  const date = typeof iso === "string" ? new Date(dateOnly ? `${iso}T00:00:00Z` : iso) : iso;
  if (Number.isNaN(date.getTime())) return null;
  const locale = intlLocale(language);
  const zone: Intl.DateTimeFormatOptions = dateOnly ? { timeZone: "UTC" } : {};
  const day = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    ...zone,
  }).format(date);
  if (style !== "datetime") return day;
  const time = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    ...zone,
  }).format(date);
  return language === "zh" ? `${day} ${time}` : `${day}, ${time}`;
}
