// Subscription and Usage Management Hook
// Handles tier checks, usage tracking, and limit enforcement

import { useState, useEffect, useCallback } from "react";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { SubscriptionTier, Subscription, UsageCounters, TierLimits } from "@/types/subscription";
import { GUEST_LIMITS } from "@/config/usageLimits";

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

// Guest usage tracking (stored in localStorage)
const GUEST_USAGE_KEY = "eatae_guest_usage";

interface GuestUsage {
  weeklyMenus: number;
  weekStartDate: string;
}

function getGuestUsage(): GuestUsage {
  try {
    const stored = localStorage.getItem(GUEST_USAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as GuestUsage;
      // Check if we need to reset (new week)
      const weekStart = getWeekStart();
      if (parsed.weekStartDate !== weekStart) {
        const reset: GuestUsage = { weeklyMenus: 0, weekStartDate: weekStart };
        localStorage.setItem(GUEST_USAGE_KEY, JSON.stringify(reset));
        return reset;
      }
      return parsed;
    }
  } catch {
    // ignore corrupt localStorage entry; fall through to fresh init below
  }
  const initial: GuestUsage = { weeklyMenus: 0, weekStartDate: getWeekStart() };
  localStorage.setItem(GUEST_USAGE_KEY, JSON.stringify(initial));
  return initial;
}

function incrementGuestMenus(): void {
  const usage = getGuestUsage();
  usage.weeklyMenus += 1;
  localStorage.setItem(GUEST_USAGE_KEY, JSON.stringify(usage));
}

function getWeekStart(): string {
  const now = new Date();
  const day = now.getUTCDay();
  const diff = now.getUTCDate() - day + (day === 0 ? -6 : 1); // Monday
  const monday = new Date(now.setUTCDate(diff));
  return monday.toISOString().split("T")[0];
}

// Guest limits imported from central config (@/config/usageLimits)

export function useSubscription(user: User | null): UseSubscriptionReturn {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [usage, setUsage] = useState<UsageCounters | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [limits, setLimits] = useState<TierLimits | null>(null);

  // Fetch subscription and usage data
  const fetchData = useCallback(async () => {
    if (!user) {
      setSubscription(null);
      setUsage(null);
      setLimits(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const resolved = await supabase.rpc("get_effective_limits");
      const current = resolved.data?.[0];
      if (resolved.error || !current) throw new Error("Limits unavailable");
      setLimits({
        weeklyMenuLimit: current.weekly_menu_limit,
        weeklyPdfLimit: current.weekly_pdf_limit,
        savedMenuLimit: current.saved_menu_limit,
        canViewFullRecipes: current.can_view_full_recipes,
        pdfWatermarked: current.pdf_watermarked,
      });
      // Fetch subscription
      const { data: subData, error: subError } = await supabase
        .from("subscriptions")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (subError && subError.code !== "PGRST116") {
        throw subError;
      }

      if (subData) {
        setSubscription({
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
          canceledAt: subData.canceled_at,
          pdfExportsAtCancel: subData.pdf_exports_at_cancel,
        });
      } else {
        // No row yet — the handle_new_user_tier trigger creates the free
        // subscription on signup, and check-subscription (service role) keeps
        // it in sync. Surface a safe in-memory default; do not write from the
        // client (RLS blocks subscription writes to prevent tier escalation).
        setSubscription({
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
        });
      }

      // Fetch usage counters
      const { data: usageData, error: usageError } = await supabase
        .from("usage_counters")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (usageError && usageError.code !== "PGRST116") {
        throw usageError;
      }

      if (usageData) {
        // Weekly counters are reset server-side inside consume_usage_quota();
        // when the stored week is stale we simply display zeroes until then.
        const currentWeekStart = getWeekStart();
        const isStaleWeek = usageData.week_start_date !== currentWeekStart;

        setUsage({
          weeklyMenus: isStaleWeek ? 0 : usageData.weekly_menus,
          weeklyPdfs: isStaleWeek ? 0 : usageData.weekly_pdfs,
          totalSavedMenus: usageData.total_saved_menus,
          weekStartDate: currentWeekStart,
        });
      } else {
        // Counters are created by the signup trigger and by the saved-menu
        // trigger; until one exists, show an empty usage state.
        setUsage({
          weeklyMenus: 0,
          weeklyPdfs: 0,
          totalSavedMenus: 0,
          weekStartDate: getWeekStart(),
        });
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
  }, [fetchData]);

  // Get current tier limits

  // Limit checks
  const canGenerateMenu = useCallback((): boolean => {
    if (!user) {
      const guestUsage = getGuestUsage();
      return guestUsage.weeklyMenus < GUEST_LIMITS.weeklyMenuLimit;
    }
    if (!limits || !usage) return false;
    if (limits.weeklyMenuLimit === -1) return true;
    return usage.weeklyMenus < limits.weeklyMenuLimit;
  }, [user, limits, usage]);

  const canExportPdf = useCallback((): boolean => {
    if (!user) return false; // Guests can't export real PDFs
    if (!limits || !usage) return false;
    if (limits.weeklyPdfLimit === -1) return true;
    return usage.weeklyPdfs < limits.weeklyPdfLimit;
  }, [user, limits, usage]);

  const canSaveMenu = useCallback((): boolean => {
    if (!user) return false; // Guests can't save
    if (!limits || !usage) return false;
    if (limits.savedMenuLimit === -1) return true;
    return usage.totalSavedMenus < limits.savedMenuLimit;
  }, [user, limits, usage]);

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
    if (!user) {
      incrementGuestMenus();
      return;
    }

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
      if (!user) {
        switch (action) {
          case "menu": {
            const guestUsage = getGuestUsage();
            if (guestUsage.weeklyMenus >= GUEST_LIMITS.weeklyMenuLimit) {
              return "You've reached your weekly menu limit. Sign up for free to continue!";
            }
            return null;
          }
          case "pdf":
            return "Create a free account to export PDFs";
          case "save":
            return "Create a free account to save menus";
          case "recipe":
            return "Create a free account to view full recipes";
        }
      }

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
