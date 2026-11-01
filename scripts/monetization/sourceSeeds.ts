/**
 * ## Modification Guide
 * Display/seed defaults live in launch-defaults.json; runtime authority is settings.
 * Reviewed private billing IDs are preserved from the test fixture, never runtime code.
 * Run extract.ts after source edits; CI compares the checked-in seed snapshot.
 */
import { USAGE_LIMITS } from "../../src/config/usageLimits";
import snapshot from "../../src/__tests__/fixtures/monetization-seeds.json";
import { parseBillingSettings } from "../../supabase/functions/_shared/payments/billing-settings";
import { getPriceForPlan } from "../../src/config/planOptions";
import { TRIGGER_MESSAGES } from "../../src/config/upgradeTriggerMessages";
import { COOKING_METHOD_ITEMS } from "../../src/data/cooking-methods/items";
import { PREFERENCE_ITEMS } from "../../src/data/preferences/items";
import en from "../../src/i18n/locales/en.json";
import zh from "../../src/i18n/locales/zh.json";
import defaults from "../../src/data/monetization/launch-defaults.json";
import { planCopyValues } from "../../src/i18n/planCopy";

/** Plan-fact placeholders the translation loader fills from plan data. */
const PLAN_COPY_KEYS = Object.keys(planCopyValues("en"));

export interface SettingSeed {
  key: string;
  group_name: string;
  value_type: string;
  value: unknown;
  constraints: Record<string, unknown>;
  description: { en: string; zh: string };
  affects: string[];
  is_public: boolean;
  audit_only: boolean;
}
const triggerSources = {
  menu_generation_limit: "menu_generation_limit",
  recipe_access: "recipe_access_limit",
  pdf_export: "pdf_export_limit",
  pdf_limit: "pdf_capacity_reached",
  premium_equipment: "premium_equipment",
  complex_preferences: "complex_preferences",
} as const;
function lookup(root: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (value, key) =>
        value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined,
      root
    );
}
export function buildSeeds() {
  const settings: SettingSeed[] = [];
  const add = (
    key: string,
    value_type: string,
    value: unknown,
    constraints: Record<string, unknown> = {},
    is_public = true,
    affects = ["pricing", "billing", "paywall"],
    audit_only = false
  ) => {
    settings.push({
      key,
      group_name: key.split(".")[0],
      value_type,
      value,
      constraints,
      description: { en: key, zh: key },
      affects,
      is_public,
      audit_only,
    });
  };
  for (const [tier, limits] of Object.entries(USAGE_LIMITS)) {
    add(
      `limits.${tier}.weekly_menus`,
      "int",
      limits.weeklyMenuLimit,
      { min: 0, max: 10000 },
      true,
      ["generate", "billing"]
    );
    add(`limits.${tier}.weekly_pdfs`, "int", limits.weeklyPdfLimit, { min: 0, max: 10000 }, true, [
      "export",
      "billing",
    ]);
  }
  for (const [key, row] of Object.entries(defaults))
    add(key, row.type, row.value, row.constraints, row.public, row.affects, row.auditOnly);
  const billingValues = Object.fromEntries(snapshot.settings.map((row) => [row.key, row.value]));
  const billing = parseBillingSettings(billingValues);
  for (const [tier, cycles] of Object.entries(billing.tiers))
    for (const [cycle, ids] of Object.entries(cycles)) {
      add(`subscription.${tier}.${cycle}_price_id`, "ref", ids.priceId, { read_only: true }, false);
      add(
        `subscription.${tier}.${cycle}_product_id`,
        "ref",
        ids.productId,
        { read_only: true },
        false
      );
      add(
        `subscription.${tier}.${cycle}_price_cents`,
        "money_cents",
        Math.round(
          Number(
            getPriceForPlan(
              tier as "home_chef" | "pro_host",
              cycle as "monthly" | "annual"
            ).replace("$", "")
          ) * 100
        ),
        { min: 1, max: 100000, read_only: true }
      );
    }
  for (const [id, source] of Object.entries(triggerSources)) {
    const message = TRIGGER_MESSAGES[source];
    add(`triggers.${id}.enabled`, "bool", true);
    add(
      `triggers.${id}.offers`,
      "enum_set",
      ["premium_equipment", "complex_preferences", "menu_generation_limit"].includes(id)
        ? ["subscription"]
        : ["menu_pass", "subscription"],
      { enum: ["menu_pass", "subscription"] }
    );
    for (const field of ["title", "description", "cta"] as const) {
      const path =
        field === "cta"
          ? message.ctaKey
          : field === "title"
            ? message.titleKey
            : message.descriptionKey;
      const english = lookup(en, path);
      const chinese = lookup(zh, path);
      if (typeof english !== "string" || typeof chinese !== "string")
        throw new Error(`Missing source translation ${path}`);
      add(
        `copy.trigger.${id}.${field}`,
        "text_i18n",
        { en: english, zh: chinese },
        {
          max_length: 4000,
          placeholders: ["price", "limit", "tier", "count", "date", ...PLAN_COPY_KEYS],
        }
      );
    }
  }
  const copy = (a: Record<string, unknown>, b: Record<string, unknown>, prefix: string) => {
    for (const [key, value] of Object.entries(a)) {
      if (typeof value === "string" && typeof b[key] === "string")
        add(
          `${prefix}.${key}`,
          "text_i18n",
          { en: value, zh: b[key] },
          {
            max_length: 4000,
            placeholders: [
              "price",
              "limit",
              "tier",
              "count",
              "date",
              "endDate",
              "startDate",
              "used",
              "total",
              "days",
              "email",
              "amount",
              "plan",
              "percentage",
              "savings",
              "refunded",
              "paid",
              "cycle",
              "menus",
              "pdfs",
              "saved",
              "percent",
              "name",
              "billingCycle",
              "remaining",
              "resetDate",
              ...PLAN_COPY_KEYS,
            ],
          }
        );
      else if (
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        b[key] &&
        typeof b[key] === "object"
      )
        copy(
          value as Record<string, unknown>,
          b[key] as Record<string, unknown>,
          `${prefix}.${key}`
        );
    }
  };
  copy(en.pricing, zh.pricing, "copy.pricing");
  copy(en.billing, zh.billing, "copy.billing");
  copy(en.exportPdf, zh.exportPdf, "copy.export");
  const options = [
    ...COOKING_METHOD_ITEMS.map((i, n) => ({
      option_id: i.id,
      kind: "method",
      tier_required: i.isPremium ? "subscription" : "free",
      status: "active",
      sort_order: n,
    })),
    ...PREFERENCE_ITEMS.map((i, n) => ({
      option_id: i.id,
      kind: "preference",
      tier_required: "free",
      status: "active",
      sort_order: n,
    })),
  ];
  return {
    settings: settings.sort((a, b) => a.key.localeCompare(b.key)),
    options: options.sort((a, b) => a.option_id.localeCompare(b.option_id)),
  };
}
