/**
 * ## Modification Guide
 * Values: app_settings only; no Stripe identifiers or fallback tier in code.
 * Data: service-only get_stripe_billing_config, verified before Stripe writes.
 * Logic: runtime-independent so unit tests exercise the deployed reader.
 */
export type PaidTier = "home_chef" | "pro_host";
export type Cycle = "monthly" | "annual";
export interface BillingConfig {
  tiers: Record<PaidTier, Record<Cycle, { priceId: string; productId: string }>>;
  prices: Map<string, { tier: PaidTier; billingCycle: Cycle }>;
  products: Map<string, PaidTier>;
}
export function parseBillingSettings(value: unknown): BillingConfig {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("stripe_settings_unavailable");
  const values = value as Record<string, unknown>;
  const tiers = {} as BillingConfig["tiers"];
  const prices: BillingConfig["prices"] = new Map();
  const products: BillingConfig["products"] = new Map();
  for (const tier of ["home_chef", "pro_host"] as const) {
    tiers[tier] = {} as BillingConfig["tiers"][PaidTier];
    for (const cycle of ["monthly", "annual"] as const) {
      const priceId = values[`subscription.${tier}.${cycle}_price_id`];
      const productId = values[`subscription.${tier}.${cycle}_product_id`];
      if (
        typeof priceId !== "string" ||
        !/^price_[A-Za-z0-9]+$/.test(priceId) ||
        typeof productId !== "string" ||
        !/^prod_[A-Za-z0-9]+$/.test(productId)
      )
        throw new Error("stripe_settings_unavailable");
      if (prices.has(priceId) || (products.has(productId) && products.get(productId) !== tier))
        throw new Error("stripe_settings_conflict");
      tiers[tier][cycle] = { priceId, productId };
      prices.set(priceId, { tier, billingCycle: cycle });
      products.set(productId, tier);
    }
  }
  return { tiers, prices, products };
}
export async function loadBillingSettings(client: {
  rpc(name: string): PromiseLike<{ data: unknown; error: unknown }>;
}): Promise<BillingConfig> {
  const { data, error } = await client.rpc("get_stripe_billing_config");
  if (error) throw new Error("stripe_settings_unavailable");
  return parseBillingSettings(data);
}
