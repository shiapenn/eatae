// Stripe Subscription Hook
// Handles Stripe checkout, subscription status, and customer portal

import { useState, useCallback, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { pageQueryOptions, BILLING_RECOVERY_TIMEOUT_MS } from "@/lib/pageData";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { SubscriptionTier, BillingCycle } from "@/types/subscription";
import { toast } from "sonner";
import { useLanguage } from "@/i18n/LanguageContext";
import { billingErrorMessage } from "@/lib/billingError";
import { readServiceFailure } from "@/lib/serviceErrors";
import { resolveCheckoutRedirectUrl, type CreateCheckoutRequestBody } from "@/hooks/useCheckout";
import type { SubscriptionDisplayState } from "../../supabase/functions/_shared/payments/subscription-state";

/** Result of a portal/resume request: `code` is the backend's stable outcome code. */
export interface SubscriptionActionResult {
  ok: boolean;
  code?: string;
  scheduled?: boolean;
  effectiveAt?: string | null;
}

interface StripeSubscriptionStatus {
  subscribed: boolean;
  tier: SubscriptionTier;
  billingCycle: BillingCycle | null;
  subscriptionEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Stripe cancel_at (scheduled cancellation time), if any. */
  cancelAt?: string | null;
  /** Scheduled plan/cycle change (e.g. annual -> monthly at period end). */
  scheduledChange?: {
    tier: string;
    billingCycle: BillingCycle;
    effectiveAt: string;
  } | null;
  /** Shared display state computed by check-subscription. */
  state?: SubscriptionDisplayState;
  status?: string;
  /** Payment provider for the current subscription ("stripe" | "paddle"). */
  provider?: string | null;
  subscriptionId?: string; // Stripe subscription ID for portal flows
  /** A refund record exists; with `subscribed: false` the plan shows as Free. */
  refunded?: boolean;
}

interface UseStripeSubscriptionReturn {
  statusError: boolean;
  statusLoading: boolean;
  statusReference: string | null;
  isLoading: boolean;
  error: string | null;
  stripeStatus: StripeSubscriptionStatus | null;
  createCheckout: (
    tier: Exclude<SubscriptionTier, "free">,
    billingCycle: BillingCycle,
    contextId?: string
  ) => Promise<void>;
  checkSubscription: (options?: {
    background?: boolean;
  }) => Promise<StripeSubscriptionStatus | null>;
  openCustomerPortal: (
    returnUrl?: string,
    options?: {
      flowType?: "subscription_update" | "subscription_cancel";
      subscriptionId?: string;
      tier?: Exclude<SubscriptionTier, "free">;
      billingCycle?: BillingCycle;
      isIntervalDowngrade?: boolean;
    }
  ) => Promise<SubscriptionActionResult>;
  resumeSubscription: () => Promise<SubscriptionActionResult>;
  cancelScheduledChange: () => Promise<SubscriptionActionResult>;
  cancelSubscription: () => Promise<SubscriptionActionResult>;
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
  const client = useQueryClient();
  const [statusLoading, setStatusLoading] = useState(Boolean(user));
  const [settledIdentity, setSettledIdentity] = useState<string | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [statusReference, setStatusReference] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripeSubscriptionStatus | null>(null);
  const { t } = useLanguage();
  const errors = t.billing.errors as Record<string, string>;

  // Check subscription status from Stripe
  const checkSubscription = useCallback(
    async (options?: { background?: boolean }): Promise<StripeSubscriptionStatus | null> => {
      if (!user) {
        setStripeStatus(null);
        return null;
      }

      if (!options?.background) {
        setStatusLoading(true);
      } else {
        await client.invalidateQueries({
          queryKey: ["stripe-status", user.id],
          refetchType: "none",
        });
      }
      try {
        // Send the hydrated session token explicitly; a check made before the session is ready
        // would otherwise come back as an anonymous "free" answer and hide the real plan.
        const { data, error: fnError } = await client.fetchQuery(
          pageQueryOptions(
            ["stripe-status", user.id],
            async () => {
              const { data: sessionData } = await supabase.auth.getSession();
              const accessToken = sessionData.session?.access_token;
              if (!accessToken) throw new Error("session_unavailable");
              const result = await supabase.functions.invoke("get-billing-status", {
                headers: { Authorization: `Bearer ${accessToken}` },
              });
              if (result.error || result.data?.error)
                throw result.error ?? new Error("billing_unavailable");
              // Recovery writes fresh rows; include their read-back in this primary query's lifetime.
              await Promise.all([
                client.refetchQueries({
                  queryKey: ["account-subscription", user.id],
                  type: "active",
                }),
                client.refetchQueries({
                  queryKey: ["subscription-refunds", user.id],
                  type: "active",
                }),
              ]);
              return result;
            },
            BILLING_RECOVERY_TIMEOUT_MS
          )
        );

        if (fnError || data?.error) {
          const message = await billingErrorMessage(
            fnError,
            data,
            errors,
            t.checkoutReturn.reference
          );
          setError(message);
          return null;
        }

        // Anonymous fallback answers never override the signed-in user's stored plan.
        if (data.authenticated === false) throw new Error("session_unavailable");

        const displayState = data.display_state ?? null;
        const status: StripeSubscriptionStatus = {
          subscribed: Boolean(data.subscribed),
          tier: data.tier || "free",
          billingCycle: data.billing_cycle ?? data.billingCycle ?? null,
          subscriptionEnd: data.current_period_end ?? data.subscriptionEnd ?? null,
          cancelAtPeriodEnd: Boolean(data.cancel_at_period_end ?? data.cancelAtPeriodEnd),
          cancelAt: data.cancel_at ?? data.cancelAt ?? null,
          scheduledChange: data.scheduled_change
            ? {
                tier: data.scheduled_change.tier,
                billingCycle: data.scheduled_change.billing_cycle,
                effectiveAt: data.scheduled_change.effective_at,
              }
            : null,
          state: displayState?.state ?? data.state,
          status: data.status,
          provider: typeof data.provider === "string" ? data.provider : null,
          subscriptionId: data.subscriptionId || undefined,
          refunded: data.refunded === true || data.status === "refunded",
        };

        // The status reader may reconcile billing rows. Refresh observed display reads together
        // before the page gate opens, including refund history created by that reconciliation.
        setStripeStatus(status);
        setStatusError(false);
        setStatusReference(null);
        setError(null);
        return status;
      } catch (err) {
        const message = await billingErrorMessage(err, null, errors, t.checkoutReturn.reference);
        setError(message);
        setStatusError(true);
        setStatusReference(message.match(/\b[A-Z0-9-]{8,24}\b/)?.[0] ?? null);
        return null;
      } finally {
        setSettledIdentity(user.id);
        setStatusLoading(false);
      }
    },
    [user?.id, errors, t.checkoutReturn.reference, client]
  );

  const refreshSubscription = useCallback(
    async (options?: { background?: boolean }) => {
      await client.invalidateQueries({
        queryKey: ["stripe-status", user?.id],
        refetchType: "none",
      });
      return checkSubscription(options);
    },
    [client, user?.id, checkSubscription]
  );

  // Check subscription on mount and when user changes
  useEffect(() => {
    if (user) {
      checkSubscription();
    } else {
      setStripeStatus(null);
    }
  }, [user?.id, checkSubscription]);

  // Create Stripe checkout session or upgrade existing subscription
  const createCheckout = useCallback(
    async (
      tier: Exclude<SubscriptionTier, "free">,
      billingCycle: BillingCycle,
      contextId?: string
    ) => {
      if (!user) {
        toast.error(errors.authentication_required);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        const body: CreateCheckoutRequestBody = {
          kind: tier === "home_chef" ? "subscription.home_chef" : "subscription.pro_host",
          billingCycle,
          contextId,
          returnUrl: window.location.origin + "/checkout/return",
        };
        const { data, error: fnError } = await supabase.functions.invoke("create-checkout", {
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
          body,
        });

        if (fnError || data?.error) {
          const message = await billingErrorMessage(
            fnError,
            data,
            errors,
            t.checkoutReturn.reference
          );
          setError(message);
          toast.error(message);
          return;
        }

        const redirectUrl = resolveCheckoutRedirectUrl(data);
        if (!redirectUrl) {
          throw new Error("missing_checkout_presentation");
        }
        window.location.href = redirectUrl;
      } catch (err) {
        const message = await billingErrorMessage(err, null, errors, t.checkoutReturn.reference);
        setError(message);
        toast.error(message);
      } finally {
        setIsLoading(false);
      }
    },
    [user, checkSubscription, errors, t.checkoutReturn.reference]
  );

  // Open Stripe customer portal with optional flow_data for direct navigation.
  // Expected backend outcomes arrive as a `code`; the toast is always a translated message.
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
    ): Promise<SubscriptionActionResult> => {
      if (!user) {
        toast.error(errors.authentication_required);
        return { ok: false, code: "authentication_required" };
      }

      setIsLoading(true);
      setError(null);

      try {
        const effectiveReturnUrl = returnUrl || window.location.href;
        if (options?.flowType === "subscription_update" && options.tier && options.billingCycle) {
          const { data, error: fnError } = await supabase.functions.invoke("manage-subscription", {
            body: {
              action: "change_plan",
              tier: options.tier,
              billing_cycle: options.billingCycle,
              is_interval_downgrade: options.isIntervalDowngrade === true,
            },
          });
          if (fnError || !data?.ok) {
            const failure = await readServiceFailure(fnError, data);
            const message = await billingErrorMessage(
              fnError,
              data,
              errors,
              t.checkoutReturn.reference
            );
            setError(message);
            if (failure.code === "paddle_downgrade_unsupported") toast.info(message);
            else toast.error(message);
            return { ok: false, code: failure.code };
          }
          await refreshSubscription();
          return {
            ok: true,
            scheduled: Boolean(data?.scheduled),
            effectiveAt: typeof data?.effective_at === "string" ? data.effective_at : null,
          };
        }

        const { data, error: fnError } = await supabase.functions.invoke("manage-subscription", {
          body: {
            action: "portal",
            returnUrl: effectiveReturnUrl,
            flowType: options?.flowType,
          },
        });
        if (
          !fnError &&
          data?.presentation === "overlay" &&
          typeof data?.transactionId === "string"
        ) {
          window.location.href = `/checkout/paddle?_ptxn=${encodeURIComponent(data.transactionId)}&purpose=update_payment_method`;
          return { ok: true };
        }
        if (fnError || !data?.url) {
          const failure = await readServiceFailure(fnError, data);
          const message = await billingErrorMessage(
            fnError,
            data,
            errors,
            t.checkoutReturn.reference
          );
          setError(message);
          if (failure.code === "cancellation_already_scheduled") toast.info(message);
          else toast.error(message);
          return { ok: false, code: failure.code };
        }
        window.location.href = data.url;
        return { ok: true };
      } catch {
        const message = await billingErrorMessage(null, null, errors, t.checkoutReturn.reference);
        setError(message);
        toast.error(message);
        return { ok: false };
      } finally {
        setIsLoading(false);
      }
    },
    [user, errors, t.checkoutReturn.reference, checkSubscription]
  );

  // Cancel a pending scheduled plan change (P3-WP06 Paddle downgrades).
  const cancelScheduledChange = useCallback(async (): Promise<SubscriptionActionResult> => {
    if (!user) return { ok: false, code: "authentication_required" };
    setIsLoading(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("manage-subscription", {
        body: { action: "cancel_scheduled_change" },
      });
      if (fnError || !data?.ok) {
        const failure = await readServiceFailure(fnError, data);
        const message = await billingErrorMessage(
          fnError,
          data,
          errors,
          t.checkoutReturn.reference
        );
        setError(message);
        toast.error(message);
        return { ok: false, code: failure.code };
      }
      await refreshSubscription();
      return { ok: true };
    } catch {
      const message = await billingErrorMessage(null, null, errors, t.checkoutReturn.reference);
      setError(message);
      toast.error(message);
      return { ok: false };
    } finally {
      setIsLoading(false);
    }
  }, [user, errors, t.checkoutReturn.reference, refreshSubscription]);

  // Resume a scheduled cancellation (owner's own subscription only, server-side).
  const resumeSubscription = useCallback(async (): Promise<SubscriptionActionResult> => {
    if (!user) return { ok: false, code: "authentication_required" };
    setIsLoading(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("manage-subscription", {
        body: { action: "resume" },
      });
      if (fnError) {
        const failure = await readServiceFailure(fnError, data);
        const message = await billingErrorMessage(
          fnError,
          data,
          { ...errors, billing_unavailable: errors.resume_unavailable },
          t.checkoutReturn.reference
        );
        setError(message);
        toast.error(message);
        return { ok: false, code: failure.code };
      }
      toast.success(t.billing.resumed);
      await checkSubscription();
      return { ok: true, code: data?.code };
    } catch {
      const message = await billingErrorMessage(
        null,
        null,
        { ...errors, billing_unavailable: errors.resume_unavailable },
        t.checkoutReturn.reference
      );
      toast.error(message);
      return { ok: false };
    } finally {
      setIsLoading(false);
    }
  }, [user, errors, t.billing.resumed, t.checkoutReturn.reference, checkSubscription]);

  // Cancel at end of billing period server-side (used directly for Paddle without hosted portal).
  const cancelSubscription = useCallback(async (): Promise<SubscriptionActionResult> => {
    if (!user) return { ok: false, code: "authentication_required" };
    setIsLoading(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("manage-subscription", {
        body: { action: "cancel", mode: "period_end" },
      });
      if (fnError || !data?.ok) {
        const failure = await readServiceFailure(fnError, data);
        const message = await billingErrorMessage(
          fnError,
          data,
          errors,
          t.checkoutReturn.reference
        );
        setError(message);
        if (failure.code === "cancellation_already_scheduled") toast.info(message);
        else toast.error(message);
        return { ok: false, code: failure.code };
      }
      await refreshSubscription({ background: true });
      return { ok: true };
    } catch {
      const message = await billingErrorMessage(null, null, errors, t.checkoutReturn.reference);
      setError(message);
      toast.error(message);
      return { ok: false };
    } finally {
      setIsLoading(false);
    }
  }, [user, errors, t.checkoutReturn.reference, refreshSubscription]);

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
    statusError,
    statusReference,
    statusLoading: Boolean(user) && (statusLoading || settledIdentity !== user?.id),
    isLoading,
    error,
    stripeStatus,
    createCheckout,
    checkSubscription: refreshSubscription,
    openCustomerPortal,
    cancelScheduledChange,
    resumeSubscription,
    cancelSubscription,
    savePaymentContext,
    restorePaymentContext,
  };
}
