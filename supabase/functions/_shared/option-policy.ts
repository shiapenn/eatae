/**
 * ## Modification Guide
 * Design: option IDs/limits come only from option_policy_current.
 * Logic: enforce both canonical and legacy aliases; no premium lists here.
 * Data: current resolved policy; subscription facts from the server repository.
 */
import { object } from "./menu-contract.ts";
import { requiredSetting, type SettingsRow } from "./settings.ts";
import type { SubscriptionFacts, Tier } from "./resolver.ts";
export function effectiveTier(
  settings: Map<string, SettingsRow>,
  sub: SubscriptionFacts | null,
  now = Date.now()
): Tier {
  const enabled = requiredSetting(
    settings,
    "offers.subscription.enabled",
    (v): v is boolean => typeof v === "boolean"
  );
  if (!enabled || !sub || !["active", "trialing"].includes(sub.status)) return "free";
  if (sub.currentPeriodEnd && !(Date.parse(sub.currentPeriodEnd) > now)) return "free";
  return sub.tier;
}
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
export function enforceOptionPolicy(input: unknown, rawPolicy: unknown, tier: Tier) {
  const data = object(input);
  const policy = object(rawPolicy);
  if (
    !Array.isArray(policy.premiumIds) ||
    !Array.isArray(policy.retiredIds) ||
    !Number.isInteger(policy.freeMaxPrefs)
  )
    throw new Error("option_policy_unavailable");
  const methods = [...new Set([...strings(data.cookingMethods), ...strings(data.devices)])];
  const preferences = [
    ...new Set([
      ...Object.values(object(data.preferencesByCategory)).flatMap(strings),
      ...strings(data.allergens),
      ...strings(data.restrictions),
    ]),
  ];
  const customMethods = strings(data.customCookingMethods);
  const customPrefs = Object.values(object(data.customPreferences)).flatMap(strings);
  const all = [...methods, ...preferences];
  const retired = new Set(strings(policy.retiredIds));
  if (all.some((id) => retired.has(id))) return "option_unavailable";
  const premium = new Set(strings(policy.premiumIds));
  if (
    tier === "free" &&
    (all.some((id) => premium.has(id)) ||
      customMethods.length > 0 ||
      preferences.length + customPrefs.length > Number(policy.freeMaxPrefs))
  )
    return "premium_option_restricted";
  return null;
}
