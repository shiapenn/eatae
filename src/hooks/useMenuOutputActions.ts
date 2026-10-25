import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { User } from "@supabase/supabase-js";
import { GeneratedMenu, MenuInput, Dish } from "@/types/menu";
import { SubscriptionTier } from "@/types/subscription";
import { useAuthGate, GatedFeature } from "@/hooks/useAuthGate";
import { useSubscription } from "@/hooks/useSubscription";
import { useUpgradeTriggers } from "@/hooks/useUpgradeTriggers";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";
import { clearPendingMenuSave, setPendingMenuSave } from "@/lib/pendingMenuSave";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/i18n/LanguageContext";

type MenuStatus = "draft" | "saved";

interface UseMenuOutputActionsArgs {
  menu: GeneratedMenu;
  input: MenuInput;
  user: User | null;
  onRegenerate: () => void;
  onMenuSaved?: () => void;
  isFromLibrary: boolean;
  menuId?: string;
  menuStatus?: MenuStatus;
  isOwner?: boolean;
}

/**
 * Centralizes side effects + workflow state for MenuOutput.
 * Component focuses on layout; this hook owns auth gating, save, regenerate,
 * recipe access, PDF export, and upgrade triggers.
 */
export function useMenuOutputActions({
  menu,
  input,
  user,
  onRegenerate,
  onMenuSaved,
  isFromLibrary,
  menuId,
  menuStatus,
  isOwner = true,
}: UseMenuOutputActionsArgs) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const authGate = useAuthGate();
  const subscription = useSubscription(user);
  const upgradeTriggers = useUpgradeTriggers();
  const { createCheckout } = useStripeSubscription(user);

  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [showRecipeTeaser, setShowRecipeTeaser] = useState(false);
  const [showRecipeAuthGate, setShowRecipeAuthGate] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showExportPdfDialog, setShowExportPdfDialog] = useState(false);
  const [showWatermarkedPreview, setShowWatermarkedPreview] = useState(false);
  const [showRefreshAuthGate, setShowRefreshAuthGate] = useState(false);
  const [pendingAction, setPendingAction] = useState<GatedFeature | null>(null);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(!isFromLibrary);
  const [menuSavedThisSession, setMenuSavedThisSession] = useState(isFromLibrary);

  const performSave = async (userId: string) => {
    if (user?.id !== userId) return;
    setIsSaving(true);
    try {
      if (menuId && menuStatus === "draft") {
        const { error } = await supabase
          .from("saved_menus")
          .update({
            status: "saved" as const,
          })
          .eq("id", menuId);
        if (error) throw error;
      } else if (menuId && !isOwner) {
        const { data, error } = await supabase.rpc("clone_shared_menu", { p_source: menuId });
        if (error) throw error;
        navigate(`/menu/${data}`);
        return;
      } else {
        throw new Error("Server-persisted menu required");
      }

      await subscription.incrementSavedMenus();
      clearPendingMenuSave();
      setHasUnsavedChanges(false);
      setMenuSavedThisSession(true);
      onMenuSaved?.();

      toast.success(t.messages.menuSaved, {
        action: {
          label: t.messages.viewMenu,
          onClick: () => navigate("/menu"),
        },
      });
    } catch (error) {
      console.error("Error saving menu:", error);
      toast.error(t.messages.failedToSaveMenu);
    } finally {
      setIsSaving(false);
    }
  };

  // Complete pending action after auth
  useEffect(() => {
    if (user && pendingAction) {
      const action = pendingAction;
      setPendingAction(null);

      switch (action) {
        case "view_recipe":
          if (selectedDish) {
            setShowRecipeAuthGate(false);
            const tier = subscription.subscription?.tier || "free";
            if (tier === "free") {
              setShowRecipeTeaser(true);
            } else {
              setShowRecipeTeaser(false);
            }
          }
          break;
        case "save_menu":
          performSave(user.id);
          break;
        case "export_pdf":
          setShowWatermarkedPreview(false);
          setShowExportPdfDialog(true);
          break;
      }
    }
  }, [user, pendingAction, subscription.subscription?.tier]);

  // beforeunload guard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && !menuSavedThisSession) {
        e.preventDefault();
        e.returnValue = "";
        return "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges, menuSavedThisSession]);

  const handleExportPDF = async () => {
    if (user && menuId) {
      const { data, error } = await supabase.functions.invoke("menu-content", { body: { menuId } });
      if (error || !data?.access) {
        toast.error(t.messages.somethingWentWrong);
        return;
      }
      if (data.access.pdf !== "clean") {
        upgradeTriggers.triggerUpgrade("recipe_access_limit", { targetTier: "home_chef" });
        return;
      }
    }
    if (!user) {
      setShowWatermarkedPreview(true);
      setPendingAction("export_pdf");
      return;
    }
    if (isOwner && subscription.usage && subscription.limits) {
      const currentTier = subscription.subscription?.tier || "free";
      if (
        upgradeTriggers.checkPdfExportLimit(subscription.usage, subscription.limits, currentTier)
      ) {
        const targetTier = upgradeTriggers.getTargetTier("pdf_export_limit", currentTier);
        upgradeTriggers.triggerUpgrade(
          currentTier === "home_chef" ? "pdf_capacity_reached" : "pdf_export_limit",
          { targetTier }
        );
        return;
      }
    }
    setShowExportPdfDialog(true);
  };

  const handleRegenerate = () => {
    if (!user) {
      setShowRefreshAuthGate(true);
      setPendingAction("regenerate_menu");
      return;
    }
    if (menuSavedThisSession) return;
    setIsRegenerating(true);
    setHasUnsavedChanges(true);
    setMenuSavedThisSession(false);
    onRegenerate();
  };

  const handleAuthFromRefreshGate = () => {
    setShowRefreshAuthGate(false);
    setShowAuthModal(true);
  };

  const handleSaveMenu = async () => {
    if (!user) {
      authGate.triggerGate("save_menu");
      setPendingAction("save_menu");
      setPendingMenuSave({ menu, input, createdAt: Date.now() });
      return;
    }
    if (subscription.usage && subscription.limits) {
      const currentTier = subscription.subscription?.tier || "free";
      if (
        upgradeTriggers.checkSavedMenusLimit(subscription.usage, subscription.limits, currentTier)
      ) {
        const targetTier = upgradeTriggers.getTargetTier("saved_menus_limit", currentTier);
        upgradeTriggers.triggerUpgrade(
          currentTier === "home_chef" ? "saved_menus_capacity" : "saved_menus_limit",
          { targetTier }
        );
        return;
      }
    }
    await performSave(user.id);
  };

  const handleViewRecipe = async (dish: Dish) => {
    if (!user || !menuId || !isOwner) return;
    setSelectedDish(null);
    const { data, error } = await supabase.functions.invoke("menu-content", { body: { menuId } });
    if (error || !data?.content || data.content.mode === "none") {
      toast.error(t.messages.somethingWentWrong);
      return;
    }
    const index = menu.dishes.indexOf(dish);
    const content = data.content.dishes.find(
      (entry: { dish_index: number }) => entry.dish_index === index
    );
    if (!content) {
      toast.error(t.messages.somethingWentWrong);
      return;
    }
    setShowRecipeTeaser(data.content.mode === "teaser");
    setShowRecipeAuthGate(false);
    setSelectedDish({ ...dish, recipe: content.recipe });
  };

  const handleAuthFromGate = () => {
    authGate.setShowGate(false);
    setShowAuthModal(true);
  };

  const handleAuthFromPdfPreview = () => {
    setShowWatermarkedPreview(false);
    setShowAuthModal(true);
  };

  const handleUpgradeFromTrigger = async (tier: SubscriptionTier, isAnnual: boolean) => {
    if (tier !== "free") {
      await createCheckout(tier, isAnnual ? "annual" : "monthly");
    }
  };

  const handleGuestRegenerateFromGate = () => {
    setShowRefreshAuthGate(false);
    setIsRegenerating(true);
    setHasUnsavedChanges(true);
    setMenuSavedThisSession(false);
    onRegenerate();
  };

  return {
    // libs
    subscription,
    authGate,
    upgradeTriggers,
    // state
    selectedDish,
    setSelectedDish,
    showRecipeTeaser,
    setShowRecipeTeaser,
    showRecipeAuthGate,
    setShowRecipeAuthGate,
    isRegenerating,
    isSaving,
    showAuthModal,
    setShowAuthModal,
    showExportPdfDialog,
    setShowExportPdfDialog,
    showWatermarkedPreview,
    setShowWatermarkedPreview,
    showRefreshAuthGate,
    setShowRefreshAuthGate,
    setPendingAction,
    hasUnsavedChanges,
    menuSavedThisSession,
    canSave: hasUnsavedChanges && !menuSavedThisSession,
    // actions
    handleExportPDF,
    handleRegenerate,
    handleAuthFromRefreshGate,
    handleSaveMenu,
    handleViewRecipe,
    handleAuthFromGate,
    handleAuthFromPdfPreview,
    handleUpgradeFromTrigger,
    handleGuestRegenerateFromGate,
  };
}
