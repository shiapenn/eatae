import { planCopyValues } from "@/i18n/planCopy";
/**
 * Monetization Health Checks & Diagnostics (Phase 7).
 *
 * ## Modification Guide
 * Design: Pure diagnostic functions returning structured results for UI rendering.
 * Logic: Validates consistency across settings (offers, quotas, copy, placeholders, prices).
 * Data: app_settings snapshot.
 */

import type { Setting } from "./settings";

export interface HealthCheckItem {
  id: string;
  nameKey: string;
  defaultName: string;
  status: "pass" | "warning" | "error";
  details: string;
}

export function validatePlaceholders(
  content: string,
  allowedPlaceholders: string[] = []
): { valid: boolean; error?: string } {
  // Check for unbalanced braces
  const stripped = content.replace(/\{[^{}]+\}/g, "");
  if (/[{}]/.test(stripped)) {
    return { valid: false, error: "Unbalanced braces or invalid placeholder syntax" };
  }

  // Extract all {token} matches
  const matches = content.match(/\{([^{}]+)\}/g);
  if (matches) {
    for (const match of matches) {
      const token = match.slice(1, -1);
      if (!allowedPlaceholders.includes(token)) {
        return { valid: false, error: `Disallowed placeholder: {${token}}` };
      }
    }
  }

  return { valid: true };
}

const PLAN_COPY_KEYS = Object.keys(planCopyValues("en"));

/** Typed plan numbers (limits/prices) that must be placeholders in saved copy. */
export const TYPED_PLAN_NUMBER_RULES: RegExp[] = [
  /\b\d+\s*(?:menu\s+)?generations?\b/i,
  /\b\d+\s*(?:clean\s+|watermarked\s+|weekly\s+)?(?:PDF|exports?)(?:s| exports?)?\b/i,
  /\b\d+\s*(?:menu\s+limit|saved\s+menus?)\b/i,
  /每周\s*(?:可(?:生成|导出)\s*)?\d+/,
  /\d+\s*(?:个|次|份)\s*(?:菜单|PDF|保存)/,
  /\$\s?\d/,
  /(?:save|节省)\s*\d+\s*%/i,
];

/** Keys of saved text settings that still contain typed plan numbers. */
export function copyWithTypedPlanNumbers(settings: Setting[]): string[] {
  return settings
    .filter((s) => s.value_type === "text_i18n" && s.value && typeof s.value === "object")
    .filter((s) =>
      Object.values(s.value as Record<string, unknown>).some(
        (text) => typeof text === "string" && TYPED_PLAN_NUMBER_RULES.some((r) => r.test(text))
      )
    )
    .map((s) => s.key);
}

export function runHealthDiagnostics(settings: Setting[]): HealthCheckItem[] {
  const index = new Map(settings.map((s) => [s.key, s]));
  const results: HealthCheckItem[] = [];

  // 1. Offer State Check
  const menuPassEnabled = index.get("offers.menu_pass.enabled")?.value === true;
  const subEnabled = index.get("offers.subscription.enabled")?.value === true;

  if (!menuPassEnabled && !subEnabled) {
    results.push({
      id: "offers_active",
      nameKey: "checkOffersActive",
      defaultName: "Active Offers Check",
      status: "error",
      details: "Both Menu Pass and Subscriptions are disabled! At least one offer must be active.",
    });
  } else if (!subEnabled) {
    results.push({
      id: "offers_active",
      nameKey: "checkOffersActive",
      defaultName: "Active Offers Check",
      status: "warning",
      details: "Subscription offer is currently paused; only À la Carte Menu Pass is active.",
    });
  } else if (!menuPassEnabled) {
    results.push({
      id: "offers_active",
      nameKey: "checkOffersActive",
      defaultName: "Active Offers Check",
      status: "warning",
      details: "Menu Pass is currently paused; only Subscriptions are active.",
    });
  } else {
    results.push({
      id: "offers_active",
      nameKey: "checkOffersActive",
      defaultName: "Active Offers Check",
      status: "pass",
      details: "Both Menu Pass and Subscription offers are active and healthy.",
    });
  }

  // 2. Translation & Copy Integrity Check
  const i18nSettings = settings.filter((s) => s.value_type === "text_i18n");
  const missingLangs: string[] = [];
  const placeholderErrors: string[] = [];

  for (const s of i18nSettings) {
    const val = s.value as { en?: string; zh?: string } | null;
    if (!val || typeof val !== "object") {
      missingLangs.push(`${s.key} (invalid object)`);
      continue;
    }
    if (!val.en || typeof val.en !== "string" || !val.en.trim()) {
      missingLangs.push(`${s.key} (missing en)`);
    }
    if (!val.zh || typeof val.zh !== "string" || !val.zh.trim()) {
      missingLangs.push(`${s.key} (missing zh)`);
    }

    const constraints = s.constraints as { placeholders?: string[] } | null;
    // Plan-fact placeholders are filled from plan data by the translation loader.
    const allowed = [...(constraints?.placeholders ?? []), ...PLAN_COPY_KEYS];

    if (val.en) {
      const v = validatePlaceholders(val.en, allowed);
      if (!v.valid) placeholderErrors.push(`${s.key} [en]: ${v.error}`);
    }
    if (val.zh) {
      const v = validatePlaceholders(val.zh, allowed);
      if (!v.valid) placeholderErrors.push(`${s.key} [zh]: ${v.error}`);
    }
  }

  if (missingLangs.length > 0) {
    results.push({
      id: "missing_translations",
      nameKey: "checkTranslations",
      defaultName: "Bilingual Copy Coverage",
      status: "error",
      details: `Missing translations in: ${missingLangs.join(", ")}`,
    });
  } else {
    results.push({
      id: "missing_translations",
      nameKey: "checkTranslations",
      defaultName: "Bilingual Copy Coverage",
      status: "pass",
      details: `All ${i18nSettings.length} copy settings have valid English and Chinese content.`,
    });
  }

  // 3. Placeholder Validation Check
  if (placeholderErrors.length > 0) {
    results.push({
      id: "placeholder_syntax",
      nameKey: "checkPlaceholders",
      defaultName: "Copy Placeholder Syntax",
      status: "error",
      details: `Placeholder errors: ${placeholderErrors.join("; ")}`,
    });
  } else {
    results.push({
      id: "placeholder_syntax",
      nameKey: "checkPlaceholders",
      defaultName: "Copy Placeholder Syntax",
      status: "pass",
      details: "All copy placeholders match their registered constraint schemas.",
    });
  }

  // 3b. Saved copy must not type plan numbers (they drift when limits/prices change).
  const typed = copyWithTypedPlanNumbers(settings);
  results.push({
    id: "copy_typed_plan_numbers",
    nameKey: "checkTypedPlanNumbers",
    defaultName: "Copy Uses Plan Placeholders",
    status: typed.length ? "error" : "pass",
    details: typed.length
      ? `Replace typed limits/prices with placeholders in: ${typed.join(", ")}`
      : "No saved copy contains typed plan limits or prices.",
  });

  // 4. Quota Hierarchy & Monotonicity Check
  const freeMenus = Number(index.get("limits.free.weekly_menus")?.value ?? 0);
  const homeChefMenus = Number(index.get("limits.home_chef.weekly_menus")?.value ?? 0);
  const proHostMenus = Number(index.get("limits.pro_host.weekly_menus")?.value ?? 0);

  const freePdfs = Number(index.get("limits.free.weekly_pdfs")?.value ?? 0);
  const homeChefPdfs = Number(index.get("limits.home_chef.weekly_pdfs")?.value ?? 0);
  const proHostPdfs = Number(index.get("limits.pro_host.weekly_pdfs")?.value ?? 0);

  if (freePdfs !== 0) {
    results.push({
      id: "quota_consistency",
      nameKey: "checkQuotas",
      defaultName: "Quota Monotonicity & Free Policy",
      status: "error",
      details: `Free tier PDF limit must be 0 per monetization policy (currently ${freePdfs}).`,
    });
  } else if (freeMenus > homeChefMenus || homeChefMenus > proHostMenus) {
    results.push({
      id: "quota_consistency",
      nameKey: "checkQuotas",
      defaultName: "Quota Monotonicity & Free Policy",
      status: "error",
      details: `Weekly menus quota must be monotonic: Free (${freeMenus}) <= Home Chef (${homeChefMenus}) <= Pro Host (${proHostMenus}).`,
    });
  } else if (homeChefPdfs > proHostPdfs) {
    results.push({
      id: "quota_consistency",
      nameKey: "checkQuotas",
      defaultName: "Quota Monotonicity & Free Policy",
      status: "error",
      details: `Weekly PDF quota must be monotonic: Home Chef (${homeChefPdfs}) <= Pro Host (${proHostPdfs}).`,
    });
  } else {
    results.push({
      id: "quota_consistency",
      nameKey: "checkQuotas",
      defaultName: "Quota Monotonicity & Free Policy",
      status: "pass",
      details: `Quotas are strictly monotonic: Menus [${freeMenus}, ${homeChefMenus}, ${proHostMenus}], PDFs [${freePdfs}, ${homeChefPdfs}, ${proHostPdfs}].`,
    });
  }

  // 5. Price Sanity Check
  const passPrice = Number(index.get("offers.menu_pass.price_cents")?.value ?? 0);
  if (!Number.isInteger(passPrice) || passPrice <= 0) {
    results.push({
      id: "price_sanity",
      nameKey: "checkPrices",
      defaultName: "Pricing & Currency Bounds",
      status: "error",
      details: `Menu Pass price must be a positive integer in cents (currently ${passPrice}).`,
    });
  } else {
    results.push({
      id: "price_sanity",
      nameKey: "checkPrices",
      defaultName: "Pricing & Currency Bounds",
      status: "pass",
      details: `Menu Pass price is valid at $${(passPrice / 100).toFixed(2)} USD (${passPrice} cents).`,
    });
  }

  return results;
}
