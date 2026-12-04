import type { SubscriptionTier } from "@/types/subscription";

export type PlanButtonRole =
  | "loading"
  | "keep_current"
  | "scheduled_target"
  | "current_plan"
  | "cycle_switch"
  | "upgrade"
  | "downgrade"
  | "select_primary"
  | "select_secondary";

export type PlanButtonVariant = "hero" | "outline" | "statusCurrent" | "statusScheduled";

export interface ResolvePlanButtonRoleParams {
  tierId: SubscriptionTier;
  currentUserTier?: SubscriptionTier;
  /** True only when this card matches the user's current tier AND (for paid tiers) current billing cycle. */
  isCurrentTier: boolean;
  /** True for a paid subscriber viewing their current tier in the OTHER billing cycle. */
  isSameTierCycleSwitch?: boolean;
  /** True for an annual subscriber switching to a monthly plan on another tier (scheduled at period end). */
  isScheduledIntervalSwitch?: boolean;
  isAuthenticated: boolean;
  isStatusLoading: boolean;
  isScheduledKeepCurrent: boolean;
  hasScheduledTarget: boolean;
  hasScheduledChange: boolean;
}

export interface PlanButtonResolution {
  role: PlanButtonRole;
  variant: PlanButtonVariant;
  clickable: boolean;
}

/**
 * Pure resolver for PricingCard CTA role and Button variant.
 *
 * Priority: loading > keep_current > scheduled_target > current_plan > actions.
 * While any scheduled change exists (`hasScheduledChange`), "Keep my current plan"
 * is the ONLY primary (`hero`) action among the plan cards; all other available
 * actions demote to secondary (`outline`).
 */
export function resolvePlanButtonRole(params: ResolvePlanButtonRoleParams): PlanButtonResolution {
  const {
    tierId,
    currentUserTier,
    isCurrentTier,
    isSameTierCycleSwitch = false,
    isScheduledIntervalSwitch = false,
    isAuthenticated,
    isStatusLoading,
    isScheduledKeepCurrent,
    hasScheduledTarget,
    hasScheduledChange,
  } = params;

  if (isStatusLoading && isAuthenticated) {
    return { role: "loading", variant: "outline", clickable: false };
  }

  if (isScheduledKeepCurrent) {
    return { role: "keep_current", variant: "hero", clickable: true };
  }

  if (hasScheduledTarget) {
    return { role: "scheduled_target", variant: "statusScheduled", clickable: false };
  }

  if (isCurrentTier) {
    return { role: "current_plan", variant: "statusCurrent", clickable: false };
  }

  if (isSameTierCycleSwitch || isScheduledIntervalSwitch) {
    return { role: "cycle_switch", variant: "outline", clickable: true };
  }

  if (!isAuthenticated) {
    return tierId === "home_chef"
      ? { role: "select_primary", variant: "hero", clickable: true }
      : { role: "select_secondary", variant: "outline", clickable: true };
  }

  if (currentUserTier === "free" || !currentUserTier) {
    if (tierId === "free") {
      return { role: "current_plan", variant: "statusCurrent", clickable: false };
    }
    return {
      role: "upgrade",
      variant: hasScheduledChange ? "outline" : "hero",
      clickable: true,
    };
  }

  if (currentUserTier === "home_chef") {
    if (tierId === "pro_host") {
      return {
        role: "upgrade",
        variant: hasScheduledChange ? "outline" : "hero",
        clickable: true,
      };
    }
    return { role: "downgrade", variant: "outline", clickable: true };
  }

  if (currentUserTier === "pro_host") {
    return { role: "downgrade", variant: "outline", clickable: true };
  }

  return { role: "select_secondary", variant: "outline", clickable: true };
}
