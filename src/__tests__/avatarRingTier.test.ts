import { describe, expect, it } from "vitest";
import { resolveActiveSubscriptionTier } from "@/hooks/useSubscription";

describe("PW2: resolveActiveSubscriptionTier (avatar ring & tier-based UI)", () => {
  it("keeps paid tier when status is active (including scheduled cancel)", () => {
    expect(resolveActiveSubscriptionTier("home_chef", "active")).toBe("home_chef");
    expect(resolveActiveSubscriptionTier("pro_host", "active")).toBe("pro_host");
  });

  it("keeps paid tier when status is trialing or past_due", () => {
    expect(resolveActiveSubscriptionTier("home_chef", "trialing")).toBe("home_chef");
    expect(resolveActiveSubscriptionTier("pro_host", "past_due")).toBe("pro_host");
  });

  it("returns free when status is canceled or ended", () => {
    expect(resolveActiveSubscriptionTier("pro_host", "canceled")).toBe("free");
    expect(resolveActiveSubscriptionTier("home_chef", "canceled")).toBe("free");
    expect(resolveActiveSubscriptionTier("pro_host", "ended")).toBe("free");
    expect(resolveActiveSubscriptionTier("home_chef", "ended")).toBe("free");
  });

  it("returns free for null/unknown tier or status", () => {
    expect(resolveActiveSubscriptionTier(null, "active")).toBe("free");
    expect(resolveActiveSubscriptionTier("pro_host", null)).toBe("free");
    expect(resolveActiveSubscriptionTier("free", "active")).toBe("free");
  });
});
