/** ## Modification Guide: resolve only tier/cycle from fresh billing settings; never trust a client price. */
import type { BillingConfig } from "./billing-settings.ts";
export function portalTargetPrice(config: BillingConfig, tier: unknown, cycle: unknown): string {
  if ((tier !== "home_chef" && tier !== "pro_host") || (cycle !== "monthly" && cycle !== "annual"))
    throw new Error("invalid_plan_selection");
  return config.tiers[tier][cycle].priceId;
}
