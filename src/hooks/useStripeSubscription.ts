// Stripe Subscription Hook
// Handles Stripe checkout, subscription status, and customer portal

import { useState, useCallback, useEffect } from "react";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { SubscriptionTier, BillingCycle } from "@/types/subscription";
import { toast } from "sonner";

interface StripeSubscriptionStatus {
  subscribed: boolean;
  tier: SubscriptionTier;
  billingCycle: BillingCycle | null;
  subscriptionEnd: string | null;
  cancelAtPeriodEnd: boolean;
  status?: string;
  subscriptionId?: string; // Stripe subscription ID for portal flows
}

interface UseStripeSubscriptionReturn {
  isLoading: boolean;
  error: string | null;
  stripeStatus: StripeSubscriptionStatus | null;
  createCheckout: (
    tier: Exclude<SubscriptionTier, "free">,
    billingCycle: BillingCycle,
    contextId?: string
  ) => Promise<void>;
  checkSubscription: () => Promise<StripeSubscriptionStatus | null>;
  openCustomerPortal: (
    returnUrl?: string,
    options?: {
      flowType?: "subscription_update" | "subscription_cancel";
      subscriptionId?: string;
      tier?: Exclude<SubscriptionTier, "free">;
      billingCycle?: BillingCycle;
      isIntervalDowngrade?: boolean;
    }
  ) => Promise<void>;
  savePaymentContext: (
    intendedAction: string,
    menuId?: string,
    tier?: SubscriptionTier,
    billingCycle?: BillingCycle
  ) => Promise<string | null>;
  restorePaymentContext: (contextId: string) => Promise<{
    menuId?: string;
    intendedAction?: string;
  } | null>;
}

export function useStripeSubscription(user: User | null): UseStripeSubscriptionReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripeSubscriptionStatus | null>(null);

  // Check subscription status from Stripe
  const checkSubscription = useCallback(async (): Promise<StripeSubscriptionStatus | null> => {
    if (!user) {
      setStripeStatus(null);
      return null;
    }

    try {
      const { data, error: fnError } = await supabase.functions.invoke("check-subscription");

      if (fnError) {
        console.error("Error checking subscription:", fnError);
        return null;
      }

      if (data.error) {
        console.error("Subscription check error:", data.error);
        return null;
      }

      const status: StripeSubscriptionStatus = {
        subscribed: data.subscribed,
        tier: data.tier || "free",
        billingCycle: data.billingCycle || null,
        subscriptionEnd: data.subscriptionEnd || null,
        cancelAtPeriodEnd: data.cancelAtPeriodEnd || false,
        status: data.status,
        subscriptionId: data.subscriptionId || undefined,
      };

      setStripeStatus(status);
      return status;
    } catch (err) {
      console.error("Failed to check subscription:", err);
      return null;
    }
  }, [user]);

  // Check subscription on mount and when user changes
  useEffect(() => {
    if (user) {
      checkSubscription();
    } else {
      setStripeStatus(null);
    }
  }, [user, checkSubscription]);

  // Create Stripe checkout session or upgrade existing subscription
  const createCheckout = useCallback(
    async (
      tier: Exclude<SubscriptionTier, "free">,
      billingCycle: BillingCycle,
      contextId?: string
    ) => {
      if (!user) {
        toast.error("Please sign in to subscribe");
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const { data, error: fnError } = await supabase.functions.invoke("create-checkout", {
          body: {
            tier,
            billingCycle,
            contextId,
            returnUrl: window.location.origin + "/pricing",
          },
        });

        if (fnError) {
          throw new Error(fnError.message);
        }

        if (data.error) {
          throw new Error(data.error);
        }

        // Handle direct subscription upgrade (no redirect needed)
        if (data.success && data.upgraded) {
          toast.success(data.message || `Successfully upgraded to ${tier}!`);
          // Refresh subscription status
          await checkSubscription();
          return;
        }

        // Handle portal redirect (for same plan or management)
        if (data.url) {
          if (data.isPortal) {
            toast.info(data.message || "Opening subscription management...");
          }
          // Open Stripe checkout/portal in same tab for consistent UX
          window.location.href = data.url;
        } else {
          throw new Error("No checkout URL returned");
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to create checkout";
        setError(message);
        toast.error(message);
      } finally {
        setIsLoading(false);
      }
    },
    [user, checkSubscription]
  );

  // Open Stripe customer portal with optional flow_data for direct navigation
  const openCustomerPortal = useCallback(
    async (
      returnUrl?: string,
      options?: {
        flowType?: "subscription_update" | "subscription_cancel";
        subscriptionId?: string;
        tier?: Exclude<SubscriptionTier, "free">;
        billingCycle?: BillingCycle;
        isIntervalDowngrade?: boolean;
      }
    ) => {
      if (!user) {
        toast.error("Please sign in to manage subscription");
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        // Use current page as return URL if not specified
        const effectiveReturnUrl = returnUrl || window.location.href;

        const { data, error: fnError } = await supabase.functions.invoke("customer-portal", {
          body: {
            returnUrl: effectiveReturnUrl,
            flowType: options?.flowType,
            subscriptionId: options?.subscriptionId,
            tier: options?.tier,
            billingCycle: options?.billingCycle,
            isIntervalDowngrade: options?.isIntervalDowngrade,
          },
        });

        if (fnError) {
          throw new Error(fnError.message);
        }

        if (data.error) {
          throw new Error(data.error);
        }

        if (data.url) {
          window.location.href = data.url;
        } else {
          throw new Error("No portal URL returned");
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to open customer portal";
        setError(message);
        toast.error(message);
      } finally {
        setIsLoading(false);
      }
    },
    [user]
  );

  // Save payment context for post-payment restoration
  const savePaymentContext = useCallback(
    async (
      intendedAction: string,
      menuId?: string,
      tier?: SubscriptionTier,
      billingCycle?: BillingCycle
    ): Promise<string | null> => {
      if (!user) return null;

      try {
        const { data, error: insertError } = await supabase
          .from("payment_contexts")
          .insert({
            user_id: user.id,
            menu_id: menuId || null,
            intended_action: intendedAction,
            tier_selection: tier && tier !== "free" ? tier : null,
            billing_cycle: billingCycle || null,
          })
          .select("id")
          .single();

        if (insertError) {
          console.error("Failed to save payment context:", insertError);
          return null;
        }

        return data.id;
      } catch (err) {
        console.error("Error saving payment context:", err);
        return null;
      }
    },
    [user]
  );

  // Restore payment context after payment (with replay attack prevention)
  // Uses atomic update to mark context as used before returning data
  const restorePaymentContext = useCallback(
    async (contextId: string): Promise<{ menuId?: string; intendedAction?: string } | null> => {
      if (!user) return null;

      try {
        // Atomically mark the context as used and retrieve data in one operation
        // This prevents replay attacks by ensuring a context can only be consumed once
        const { data, error: updateError } = await supabase
          .from("payment_contexts")
          .update({ used_at: new Date().toISOString() })
          .eq("id", contextId)
          .eq("user_id", user.id)
          .is("used_at", null) // Only update if not already used
          .select("menu_id, intended_action")
          .maybeSingle();

        if (updateError) {
          console.error("Error marking payment context as used:", updateError);
          return null;
        }

        // If no data returned, the context was already used or doesn't exist
        if (!data) {
          console.warn("Payment context not found or already used:", contextId);
          return null;
        }

        // Clean up: delete the used context
        await supabase.from("payment_contexts").delete().eq("id", contextId);

        return {
          menuId: data.menu_id || undefined,
          intendedAction: data.intended_action || undefined,
        };
      } catch (err) {
        console.error("Error restoring payment context:", err);
        return null;
      }
    },
    [user]
  );

  return {
    isLoading,
    error,
    stripeStatus,
    createCheckout,
    checkSubscription,
    openCustomerPortal,
    savePaymentContext,
    restorePaymentContext,
  };
}
