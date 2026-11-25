// Subscription and Usage Management Hook
// Handles tier checks, usage tracking, and limit enforcement

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pageQueryOptions } from "@/lib/pageData";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { SubscriptionTier, Subscription, UsageCounters, TierLimits } from "@/types/subscription";

interface UseSubscriptionReturn {
  subscription: Subscription | null;
  usage: UsageCounters | null;
  limits: TierLimits | null;
  loading: boolean;
  error: string | null;
  // Limit checks
  canGenerateMenu: () => boolean;
  canExportPdf: () => boolean;
  canSaveMenu: () => boolean;
  canViewFullRecipes: () => boolean;
  isPdfWatermarked: () => boolean;
  // Usage tracking
  incrementMenuGeneration: () => Promise<void>;
  incrementPdfExport: () => Promise<void>;
  incrementSavedMenus: () => Promise<void>;
  refreshUsage: () => Promise<void>;
  // Upgrade prompts
  getUpgradeReason: (action: "menu" | "pdf" | "save" | "recipe") => string | null;
}

export const subscriptionKey = (userId: string | undefined) =>
  ["account-subscription", userId] as const;

const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing", "past_due"]);

/** Display tier for avatar ring & tier-based UI: "free" unless status is active, trialing, or past_due. */
export function resolveActiveSubscriptionTier(
  tier: string | null | undefined,
  status: string | null | undefined
): SubscriptionTier {
  if (!status || !ACTIVE_SUBSCRIPTION_STATUSES.has(status)) return "free";
  if (tier === "home_chef" || tier === "pro_host") return tier;
  return "free";
}

function getWeekStart(): string {
  const now = new Date();
  const day = now.getUTCDay();
  const diff = now.getUTCDate() - day + (day === 0 ? -6 : 1); // Monday
  const monday = new Date(now.setUTCDate(diff));
  return monday.toISOString().split("T")[0];
}

export function subscriptionOptions(user: User) {
  return pageQueryOptions(subscriptionKey(user.id), async () => {
    const [resolved, subResult, usageResult] = await Promise.all([
      supabase.rpc("get_effective_limits"),
      supabase
        .from("billing_subscriptions")
        .select("*")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from("usage_counters").select("*").eq("user_id", user.id).maybeSingle(),
    ]);
    const current = resolved.data?.[0];
    if (resolved.error || !current) throw new Error("Limits unavailable");
    const nextLimits: TierLimits = {
      weeklyMenuLimit: current.weekly_menu_limit,
      weeklyPdfLimit: current.weekly_pdf_limit,
      savedMenuLimit: current.saved_menu_limit,
      canViewFullRecipes: current.can_view_full_recipes,
      pdfWatermarked: current.pdf_watermarked,
    };

    // Fetch subscription
    const { data: subData, error: subError } = subResult;

    if (subError && subError.code !== "PGRST116") {
      throw subError;
    }

    let nextSubscription: Subscription;
    if (subData) {
      nextSubscription = {
        id: subData.id,
        userId: user.id,
        tier: resolveActiveSubscriptionTier(subData.tier, subData.status),
        billingCycle: subData.billing_cycle as Subscription["billingCycle"],
        status: subData.status as Subscription["status"],
        stripeSubscriptionId: subData.provider_subscription_id,
        stripeCustomerId: subData.provider_customer_id,
        currentPeriodStart: subData.current_period_start,
        currentPeriodEnd: subData.current_period_end,
        cancelAtPeriodEnd: subData.cancel_at_period_end,
        cancelAt: subData.cancel_at ?? null,
        canceledAt: subData.canceled_at,
        pdfExportsAtCancel: null,
      };
    } else {
      // No row yet — the handle_new_user_tier trigger creates the free
      // subscription on signup, and check-subscription (service role) keeps
      // it in sync. Surface a safe in-memory default; do not write from the
      // client (RLS blocks subscription writes to prevent tier escalation).
      nextSubscription = {
        id: "",
        userId: user.id,
        tier: "free",
        billingCycle: null,
        status: "active",
        stripeSubscriptionId: null,
        stripeCustomerId: null,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        pdfExportsAtCancel: null,
      };
    }

    // Fetch usage counters
    const { data: usageData, error: usageError } = usageResult;

    if (usageError && usageError.code !== "PGRST116") {
      throw usageError;
    }

    let nextUsage: UsageCounters;
    if (usageData) {
      // Weekly counters are reset server-side inside consume_usage_quota();
      // when the stored week is stale we simply display zeroes until then.
      const currentWeekStart = getWeekStart();
      const isStaleWeek = usageData.week_start_date !== currentWeekStart;

      nextUsage = {
        weeklyMenus: isStaleWeek ? 0 : usageData.weekly_menus,
        weeklyPdfs: isStaleWeek ? 0 : usageData.weekly_pdfs,
        totalSavedMenus: usageData.total_saved_menus,
        weekStartDate: currentWeekStart,
      };
    } else {
      // Counters are created by the signup trigger and by the saved-menu
      // trigger; until one exists, show an empty usage state.
      nextUsage = {
        weeklyMenus: 0,
        weeklyPdfs: 0,
        totalSavedMenus: 0,
        weekStartDate: getWeekStart(),
      };
    }
    return { subscription: nextSubscription, usage: nextUsage, limits: nextLimits };
  });
}

export function useSubscription(user: User | null): UseSubscriptionReturn {
  const client = useQueryClient();
  const query = useQuery({
    ...pageQueryOptions(subscriptionKey(user?.id), async () =>
      user ? subscriptionOptions(user).queryFn() : null
    ),
    enabled: Boolean(user),
    refetchOnWindowFocus: false,
  });
  const subscription = query.data?.subscription ?? null;
  const usage = query.data?.usage ?? null;
  const limits = query.data?.limits ?? null;
  const loading = Boolean(user) && query.isPending;
  const error = query.isError ? "subscription_unavailable" : null;
  const setUsage = (update: (prev: UsageCounters | null) => UsageCounters | null) => {
    client.setQueryData<NonNullable<typeof query.data>>(subscriptionKey(user?.id), (prev) => {
      if (!prev) return prev;
      const nextUsage = update(prev.usage);
      return nextUsage ? { ...prev, usage: nextUsage } : prev;
    });
  };
  const fetchData = useCallback(async () => {
    await query.refetch();
  }, [query.refetch]);

  // Get current tier limits

  // Limit checks
  const canGenerateMenu = useCallback((): boolean => {
    if (!user) return false;
    if (!limits || !usage) return false;
    if (limits.weeklyMenuLimit === -1) return true;
    return usage.weeklyMenus < limits.weeklyMenuLimit;
  }, [user, limits, usage]);

  const canExportPdf = useCallback((): boolean => {
    if (!user) return false;
    if (!limits || !usage) return false;
    if (limits.weeklyPdfLimit === -1) return true;
    return usage.weeklyPdfs < limits.weeklyPdfLimit;
  }, [user, limits, usage]);

  const canSaveMenu = useCallback((): boolean => {
    return Boolean(user);
  }, [user]);

  const canViewFullRecipes = useCallback((): boolean => {
    if (!user) return false;
    return limits?.canViewFullRecipes ?? false;
  }, [user, limits]);

  const isPdfWatermarked = useCallback((): boolean => {
    if (!user) return true;
    return limits?.pdfWatermarked ?? true;
  }, [user, limits]);

  // Usage tracking.
  // Menu generation quota is consumed server-side inside the generate-menu edge
  // function (atomic check-and-increment), so here we only mirror local state.
  const incrementMenuGeneration = useCallback(async () => {
    if (!user) return;

    if (!usage) return;
    setUsage((prev) => (prev ? { ...prev, weeklyMenus: prev.weeklyMenus + 1 } : null));
  }, [user, usage]);

  // PDF exports use an atomic server-side check-and-increment that refuses the
  // export once the plan's weekly allowance is exhausted.
  const incrementPdfExport = useCallback(async () => {
    if (!user || !usage) return;

    try {
      // Quota is consumed by the `consume-quota` edge function; the database
      // routine behind it is service-role only and cannot be called from here.
      const { data, error } = await supabase.functions.invoke("consume-quota", {
        body: { kind: "pdf" },
      });

      const result = (Array.isArray(data) ? data[0] : data) as {
        allowed?: boolean;
        used?: number;
      } | null;

      if (error && result?.allowed !== false) throw error;
      if (!result?.allowed) {
        throw new Error("PDF export quota exceeded");
      }

      const used = result.used ?? usage.weeklyPdfs + 1;
      setUsage((prev) => (prev ? { ...prev, weeklyPdfs: used } : null));
    } catch (err) {
      console.error("Error recording PDF export:", err);
      throw err;
    }
  }, [user, usage]);

  // The saved-menu cap is enforced by a database trigger on saved_menus, and
  // usage_counters.total_saved_menus is synced by that same trigger. Here we
  // only mirror the new value into local state.
  const incrementSavedMenus = useCallback(async () => {
    if (!user || !usage) return;
    setUsage((prev) => (prev ? { ...prev, totalSavedMenus: prev.totalSavedMenus + 1 } : null));
  }, [user, usage]);

  const refreshUsage = useCallback(async () => {
    await fetchData();
  }, [fetchData]);

  // Upgrade reasons
  const getUpgradeReason = useCallback(
    (action: "menu" | "pdf" | "save" | "recipe"): string | null => {
      if (!user) return null;

      if (!limits || !usage) return null;

      switch (action) {
        case "menu":
          if (limits.weeklyMenuLimit !== -1 && usage.weeklyMenus >= limits.weeklyMenuLimit) {
            return "You've reached your weekly menu limit. Upgrade to Home Chef for unlimited menus!";
          }
          break;
        case "pdf":
          if (limits.weeklyPdfLimit !== -1 && usage.weeklyPdfs >= limits.weeklyPdfLimit) {
            return `You've used all ${limits.weeklyPdfLimit} PDF exports this week. Upgrade for more!`;
          }
          break;
        case "save":
          if (limits.savedMenuLimit !== -1 && usage.totalSavedMenus >= limits.savedMenuLimit) {
            return `You've reached your ${limits.savedMenuLimit} saved menu limit. Upgrade for more!`;
          }
          break;
        case "recipe":
          if (!limits.canViewFullRecipes) {
            return "Upgrade to Home Chef to view full recipes with techniques!";
          }
          break;
      }

      return null;
    },
    [user, limits, usage]
  );

  return {
    subscription,
    usage,
    limits,
    loading,
    error,
    canGenerateMenu,
    canExportPdf,
    canSaveMenu,
    canViewFullRecipes,
    isPdfWatermarked,
    incrementMenuGeneration,
    incrementPdfExport,
    incrementSavedMenus,
    refreshUsage,
    getUpgradeReason,
  };
}
