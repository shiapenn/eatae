/**
 * ## Modification Guide
 * Design: owner export and shared-view Save are separate workflows.
 * Logic: recipe/export decisions always come from the current server resolver.
 * Data: menu-content, authorize-menu-export and clone_shared_menu; no client recipe writes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";
import type { GeneratedMenu, Dish } from "@/types/menu";
import type { SubscriptionTier } from "@/types/subscription";
import { useSubscription } from "@/hooks/useSubscription";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";
import { useUpgradeTriggers } from "@/hooks/useUpgradeTriggers";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/i18n/LanguageContext";
import { PENDING_CLONE_KEY } from "@/lib/pendingGeneration";
import { recipeOnly } from "../../supabase/functions/_shared/menu-contract";
import { readServiceFailure } from "@/lib/serviceErrors";
import { recipesFromMenuContent, type RecipeLike } from "@/lib/pdf/recipePages";

export function useMenuOutputActions({
  menu,
  user,
  menuId,
  isOwner = true,
  purchased = false,
  initialContent,
}: {
  menu: GeneratedMenu;
  user: User | null;
  menuId?: string;
  isOwner?: boolean;
  purchased?: boolean;
  initialContent?: {
    mode: "none" | "teaser" | "full";
    dishes: Array<{ dish_index: number; recipe: unknown }>;
  };
}) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const subscription = useSubscription(user);
  const stripeSubscription = useStripeSubscription(user);
  const upgradeTriggers = useUpgradeTriggers();
  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [showRecipeTeaser, setShowRecipeTeaser] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showExportPdfDialog, setShowExportPdfDialog] = useState(false);
  const saving = useRef(false);
  const contentCache = useRef<{
    mode: "none" | "teaser" | "full";
    dishes: Array<{ dish_index: number; recipe: unknown }>;
  } | null>(initialContent || null);

  const prevMenuIdRef = useRef<string | undefined>(menuId);
  const prevPurchasedRef = useRef<boolean>(purchased);

  const invalidateContentCache = useCallback(() => {
    contentCache.current = null;
    setSelectedDish(null);
    setShowRecipeTeaser(false);
  }, []);

  // Invalidate or reset cache when menuId changes
  useEffect(() => {
    if (menuId !== prevMenuIdRef.current) {
      prevMenuIdRef.current = menuId;
      contentCache.current = initialContent || null;
      setSelectedDish(null);
      setShowRecipeTeaser(false);
    }
  }, [menuId, initialContent]);

  // Invalidate cache after purchase fulfillment to ensure full recipes refetch
  useEffect(() => {
    if (purchased && !prevPurchasedRef.current) {
      invalidateContentCache();
    }
    prevPurchasedRef.current = purchased;
  }, [purchased, invalidateContentCache]);

  useEffect(() => {
    if (initialContent) {
      contentCache.current = initialContent;
    }
  }, [initialContent]);

  const performClone = useCallback(async () => {
    if (!user || !menuId || isOwner || saving.current) return;
    saving.current = true;
    setIsSaving(true);
    try {
      const { data, error } = await supabase.rpc("clone_shared_menu", { p_source: menuId });
      if (error || typeof data !== "string") throw error ?? new Error("clone_failed");
      invalidateContentCache();
      localStorage.removeItem(PENDING_CLONE_KEY);
      setShowAuthModal(false);
      navigate(`/menu/${data}`, { replace: true });
    } catch {
      toast.error(t.messages.failedToSaveMenu);
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }, [user, menuId, isOwner, t, navigate, invalidateContentCache]);

  useEffect(() => {
    if (user && isOwner && menuId && localStorage.getItem(PENDING_CLONE_KEY) === menuId) {
      localStorage.removeItem(PENDING_CLONE_KEY);
      setShowAuthModal(false);
      return;
    }
    if (user && menuId && localStorage.getItem(PENDING_CLONE_KEY) === menuId) void performClone();
  }, [user, menuId, isOwner, performClone]);

  const handleSaveMenu = () => {
    if (!menuId || isOwner) return;
    if (!user) {
      try {
        localStorage.setItem(PENDING_CLONE_KEY, menuId);
      } catch {
        toast.error(t.messages.somethingWentWrong);
        return;
      }
      setShowAuthModal(true);
      return;
    }
    void performClone();
  };
  const handleExportPDF = async () => {
    if (!user || !menuId || !isOwner) return;
    const { data, error } = await supabase.functions.invoke("menu-content", { body: { menuId } });
    if (error || !data?.access) {
      toast.error(t.messages.somethingWentWrong);
      return;
    }
    if (data.access.pdf !== "clean") {
      const isSubscriber = subscription.subscription?.tier !== "free";
      upgradeTriggers.triggerUpgrade(isSubscriber ? "pdf_limit" : "pdf_export", {
        targetTier: isSubscriber ? "pro_host" : "home_chef",
        menuId,
      });
      return;
    }
    setShowExportPdfDialog(true);
  };
  const authorizeExport = async (): Promise<boolean> => {
    if (!user || !menuId || !isOwner) return false;
    const { data, error } = await supabase.functions.invoke("authorize-menu-export", {
      body: { menuId },
    });
    if (error || data?.allowed !== true) {
      const failure = await readServiceFailure(error, data);
      if (failure.status === 429) {
        upgradeTriggers.triggerUpgrade("pdf_limit", { targetTier: "pro_host", menuId });
      } else {
        // Credit use and export log are one server transaction: a failure never uses a credit.
        toast.error(t.exportFailures.failedNoCredit);
      }
      return false;
    }
    return true;
  };
  /** Fresh full recipes for the browser PDF fallback; null when the server grants no full recipes. */
  const loadExportRecipes = async (): Promise<RecipeLike[] | null> => {
    if (!user || !menuId || !isOwner) return null;
    const { data, error } = await supabase.functions.invoke("menu-content", { body: { menuId } });
    if (error) return null;
    return recipesFromMenuContent(data?.content, menu.dishes.length);
  };
  const handleViewRecipe = async (dish: Dish) => {
    if (!user || !menuId || !isOwner) return;

    let contentData = contentCache.current;
    if (!contentData) {
      setSelectedDish(null);
      const { data, error } = await supabase.functions.invoke("menu-content", { body: { menuId } });
      if (error || !data?.content || data.content.mode === "none") {
        toast.error(t.messages.somethingWentWrong);
        return;
      }
      contentData = data.content;
      contentCache.current = contentData;
    }

    if (!contentData || !Array.isArray(contentData.dishes)) {
      toast.error(t.messages.somethingWentWrong);
      return;
    }

    const index = menu.dishes.indexOf(dish);
    const content = contentData.dishes?.find(
      (entry: { dish_index: number }) => entry.dish_index === index
    );
    if (!content) {
      toast.error(t.messages.somethingWentWrong);
      return;
    }
    const userHasFullEntitlement = Boolean(
      purchased ||
      subscription.subscription?.tier === "home_chef" ||
      subscription.subscription?.tier === "pro_host"
    );
    const effectiveMode = userHasFullEntitlement ? contentData.mode : "teaser";
    setShowRecipeTeaser(effectiveMode === "teaser");
    setSelectedDish({ ...dish, recipe: recipeOnly(content.recipe) });
  };
  const handleUpgradeFromTrigger = async (tier: SubscriptionTier, isAnnual: boolean) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    const targetTier = tier === "free" ? "home_chef" : tier;
    await stripeSubscription.createCheckout(targetTier, isAnnual ? "annual" : "monthly");
  };
  const handlePurchaseMenuPass = async (targetMenuId?: string) => {
    const id = targetMenuId || menuId;
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (!id) return;
    try {
      const { data, error } = await supabase.functions.invoke("create-checkout", {
        body: {
          mode: "payment",
          item_type: "menu_pass",
          menuId: id,
          menu_id: id,
          returnUrl: `${window.location.origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}&menu_id=${id}`,
        },
      });
      if (error || data?.error || !data?.url) {
        let serverError: string | undefined = data?.error;
        if (!serverError && error && typeof error === "object" && "context" in error) {
          try {
            const body = await (error as { context: Response }).context.json();
            serverError = body?.error || body?.message;
          } catch {
            // context read optional
          }
        }
        console.error(
          "[BUY-MENU-PASS] create-checkout failed:",
          serverError || error || data?.error
        );
        toast.error(serverError || t.messages.somethingWentWrong);
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      console.error("[BUY-MENU-PASS] Exception during checkout:", err);
      toast.error(t.messages.somethingWentWrong);
    }
  };
  return {
    subscription,
    upgradeTriggers,
    selectedDish,
    setSelectedDish,
    showRecipeTeaser,
    setShowRecipeTeaser,
    isSaving,
    showAuthModal,
    setShowAuthModal,
    showExportPdfDialog,
    setShowExportPdfDialog,
    handleExportPDF,
    authorizeExport,
    loadExportRecipes,
    handleSaveMenu,
    handleViewRecipe,
    handleUpgradeFromTrigger,
    handlePurchaseMenuPass,
    invalidateContentCache,
    menuId,
  };
}
