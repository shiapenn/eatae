/**
 * ## Modification Guide
 * Design/copy: clients display this decision; settings own limits and offer state.
 * Logic: this is the sole per-menu access decision, independent of Deno for tests.
 * Data: inject a server-only repository; userId MUST be from a verified JWT.
 * Read current ownership, purchase and subscription on every call; never cache access.
 */
import { requiredSetting, SettingsUnavailableError, type SettingsRow } from "./settings.ts";

export type Tier = "free" | "home_chef" | "pro_host";
export interface MenuAccessFacts {
  id: string;
  ownerId: string | null;
  isShared: boolean;
  status: "saved" | "deleted";
}
export interface SubscriptionFacts {
  tier: Tier;
  status: "active" | "trialing" | "past_due" | "canceled";
  currentPeriodEnd: string | null;
}
export interface PurchaseFacts {
  userId: string | null;
  menuId: string | null;
  status: "pending" | "paid" | "refunded" | "disputed" | "failed";
}
export interface AccessDecision {
  role: "guest" | "shared_viewer" | "owner" | "unavailable";
  overview: boolean;
  recipe: "none" | "teaser" | "full";
  pdf: "none" | "clean";
  pdfQuota: "none" | "tier" | "unlimited";
  tier: Tier;
  reason: "not_found" | "shared_overview" | "paid_menu" | "subscription" | "free_owner";
}
export interface AccessRepository {
  menu(menuId: string): Promise<MenuAccessFacts | null>;
  settings(): Promise<Map<string, SettingsRow>>;
  // Return current server facts only, never client tier or checkout-return parameters.
  subscription(userId: string): Promise<SubscriptionFacts | null>;
  purchase(userId: string, menuId: string): Promise<PurchaseFacts | null>;
}
export class AccessUnavailableError extends Error {}
const boolean = (value: unknown): value is boolean => typeof value === "boolean";
const unavailable = (): AccessDecision => ({
  role: "unavailable",
  overview: false,
  recipe: "none",
  pdf: "none",
  pdfQuota: "none",
  tier: "free",
  reason: "not_found",
});
export function createAccessResolver(repository: AccessRepository, now: () => number = Date.now) {
  return async function resolveAccess(
    userId: string | null,
    menuId: string
  ): Promise<AccessDecision> {
    try {
      const menu = await repository.menu(menuId);
      if (!menu || menu.id !== menuId || menu.status !== "saved") return unavailable();
      const owner = userId !== null && menu.ownerId === userId;
      if (!owner) {
        if (!menu.isShared || menu.status !== "saved") return unavailable();
        return {
          role: userId ? "shared_viewer" : "guest",
          overview: true,
          recipe: "none",
          pdf: "none",
          pdfQuota: "none",
          tier: "free",
          reason: "shared_overview",
        };
      }
      const [settings, purchase] = await Promise.all([
        repository.settings(),
        repository.purchase(userId, menuId),
      ]);
      const subscriptionsEnabled = requiredSetting(
        settings,
        "offers.subscription.enabled",
        boolean
      );
      const passesEnabled = requiredSetting(settings, "offers.menu_pass.enabled", boolean);
      if (!subscriptionsEnabled && !passesEnabled)
        throw new SettingsUnavailableError("Invalid offer state");
      // Disabling new sales does not revoke an existing paid Menu Pass.
      if (purchase?.status === "paid" && purchase.userId === userId && purchase.menuId === menuId)
        return {
          role: "owner",
          overview: true,
          recipe: "full",
          pdf: "clean",
          pdfQuota: "unlimited",
          tier: "free",
          reason: "paid_menu",
        };
      const subscription = subscriptionsEnabled ? await repository.subscription(userId) : null;
      const end = subscription?.currentPeriodEnd ? Date.parse(subscription.currentPeriodEnd) : null;
      // A known elapsed period cannot preserve benefits if reconciliation has fallen behind.
      const current = end === null || (Number.isFinite(end) && end > now());
      if (
        subscription &&
        current &&
        (subscription.status === "active" || subscription.status === "trialing") &&
        (subscription.tier === "home_chef" || subscription.tier === "pro_host")
      )
        return {
          role: "owner",
          overview: true,
          recipe: "full",
          pdf: "clean",
          pdfQuota: "tier",
          tier: subscription.tier,
          reason: "subscription",
        };
      return {
        role: "owner",
        overview: true,
        recipe: "teaser",
        pdf: "none",
        pdfQuota: "none",
        tier: "free",
        reason: "free_owner",
      };
    } catch {
      // Distinguish service failure from denial; callers must return retryable 503, no content.
      throw new AccessUnavailableError("Access verification temporarily unavailable");
    }
  };
}
