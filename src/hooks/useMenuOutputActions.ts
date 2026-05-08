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
    setIsSaving(true);
    try {
      if (menuId && menuStatus === "draft") {
        const { error } = await supabase
          .from("saved_menus")
          .update({
            user_id: userId,
            status: "saved" as const,
          })
          .eq("id", menuId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("saved_menus").insert({
          user_id: userId,
          menu_name: menu.carteBlanche.phrase,
          carte_blanche_phrase: menu.carteBlanche.phrase,
          carte_blanche_symbol: menu.carteBlanche.symbol,
          dining_date: input.date,
          diners: input.persons,
          location: input.location,
          budget: input.budget,
          currency: input.currency,
          // Supabase Json type does not narrow to GeneratedMenu/MenuInput shapes;
          // cast through unknown to satisfy the generated insert type.
          menu_data: menu as unknown as never,
          input_data: input as unknown as never,
          status: "saved" as const,
        });
        if (error) throw error;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const handleExportPDF = () => {
    if (!user) {
      setShowWatermarkedPreview(true);
      setPendingAction("export_pdf");
      return;
    }
    if (subscription.usage && subscription.limits) {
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

  const handleViewRecipe = (dish: Dish) => {
    setSelectedDish(dish);
    if (!user) {
      setShowRecipeAuthGate(true);
      setShowRecipeTeaser(false);
      setPendingAction("view_recipe");
      return;
    }
    const currentTier = subscription.subscription?.tier || "free";
    if (currentTier === "free") {
      setShowRecipeTeaser(true);
      setShowRecipeAuthGate(false);
      return;
    }
    setShowRecipeTeaser(false);
    setShowRecipeAuthGate(false);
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
