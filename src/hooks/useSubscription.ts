// Subscription and Usage Management Hook
// Handles tier checks, usage tracking, and limit enforcement

import { useState, useEffect, useCallback } from "react";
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

interface SubscriptionCacheEntry {
  subscription: Subscription;
  usage: UsageCounters;
  limits: TierLimits;
  userId: string;
}

let activeCache: SubscriptionCacheEntry | null = null;
const SUBSCRIPTION_UPDATE_EVENT = "eatae:subscription_updated";

function getWeekStart(): string {
  const now = new Date();
  const day = now.getUTCDay();
  const diff = now.getUTCDate() - day + (day === 0 ? -6 : 1); // Monday
  const monday = new Date(now.setUTCDate(diff));
  return monday.toISOString().split("T")[0];
}

export function useSubscription(user: User | null): UseSubscriptionReturn {
  const hasCachedData = Boolean(user && activeCache && activeCache.userId === user.id);
  const [subscription, setSubscription] = useState<Subscription | null>(
    hasCachedData ? activeCache!.subscription : null
  );
  const [usage, setUsage] = useState<UsageCounters | null>(
    hasCachedData ? activeCache!.usage : null
  );
  const [loading, setLoading] = useState<boolean>(!hasCachedData);
  const [error, setError] = useState<string | null>(null);
  const [limits, setLimits] = useState<TierLimits | null>(
    hasCachedData ? activeCache!.limits : null
  );

  // Fetch subscription and usage data
  const fetchData = useCallback(async () => {
    if (!user) {
      activeCache = null;
      setSubscription(null);
      setUsage(null);
      setLimits(null);
      setLoading(false);
      return;
    }

    // Only show loading indicator if we have no existing cached data for this user
    if (!activeCache || activeCache.userId !== user.id) {
      setLoading(true);
    }
    setError(null);

    try {
      const resolved = await supabase.rpc("get_effective_limits");
      const current = resolved.data?.[0];
      if (resolved.error || !current) throw new Error("Limits unavailable");
      const nextLimits: TierLimits = {
        weeklyMenuLimit: current.weekly_menu_limit,
        weeklyPdfLimit: current.weekly_pdf_limit,
        savedMenuLimit: current.saved_menu_limit,
        canViewFullRecipes: current.can_view_full_recipes,
        pdfWatermarked: current.pdf_watermarked,
      };
      setLimits(nextLimits);

      // Fetch subscription
      const { data: subData, error: subError } = await supabase
        .from("subscriptions")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (subError && subError.code !== "PGRST116") {
        throw subError;
      }

      let nextSubscription: Subscription;
      if (subData) {
        nextSubscription = {
          id: subData.id,
          userId: subData.user_id,
          tier: subData.tier as SubscriptionTier,
          billingCycle: subData.billing_cycle as Subscription["billingCycle"],
          status: subData.status as Subscription["status"],
          stripeSubscriptionId: subData.stripe_subscription_id,
          stripeCustomerId: subData.stripe_customer_id,
          currentPeriodStart: subData.current_period_start,
          currentPeriodEnd: subData.current_period_end,
          cancelAtPeriodEnd: subData.cancel_at_period_end,
          cancelAt: subData.cancel_at ?? null,
          canceledAt: subData.canceled_at,
          pdfExportsAtCancel: subData.pdf_exports_at_cancel,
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
      setSubscription(nextSubscription);

      // Fetch usage counters
      const { data: usageData, error: usageError } = await supabase
        .from("usage_counters")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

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
      setUsage(nextUsage);

      const cacheEntry: SubscriptionCacheEntry = {
        subscription: nextSubscription,
        usage: nextUsage,
        limits: nextLimits,
        userId: user.id,
      };
      activeCache = cacheEntry;

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(SUBSCRIPTION_UPDATE_EVENT, { detail: cacheEntry }));
      }
    } catch (err) {
      setLimits(null);
      console.error("Error fetching subscription data:", err);
      setError("Failed to load subscription data");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchData();

    if (!user || typeof window === "undefined") return;

    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<SubscriptionCacheEntry>;
      if (customEvent.detail && customEvent.detail.userId === user.id) {
        setSubscription(customEvent.detail.subscription);
        setUsage(customEvent.detail.usage);
        setLimits(customEvent.detail.limits);
        setLoading(false);
      }
    };

    const handleFocus = () => {
      fetchData();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchData();
      }
    };

    window.addEventListener(SUBSCRIPTION_UPDATE_EVENT, handleSync);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener(SUBSCRIPTION_UPDATE_EVENT, handleSync);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchData, user]);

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
