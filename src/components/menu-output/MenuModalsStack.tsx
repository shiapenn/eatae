// MenuModalsStack
// Co-located stack of modals/gates rendered by MenuOutput. Owns no state of
// its own — all visibility flags and callbacks come from the parent (typically
// `useMenuOutputActions`).
//
// ## Modification Guide
// - To add a new modal, add it here and thread its props from MenuOutput.
// - All side-effects (auth, upgrade triggers, recipe gating) live in
//   `useMenuOutputActions` and the consumer hooks it composes.
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";
import type { GeneratedMenu, MenuInput, Dish } from "@/types/menu";
import { AuthModal } from "@/components/AuthModal";
import { ExportPdfDialog } from "@/components/ExportPdfDialog";
import { FeatureGateModal } from "@/components/FeatureGateModal";
import { UpgradeTriggerModal } from "@/components/UpgradeTriggerModal";
import { WatermarkedPdfPreview } from "@/components/WatermarkedPdfPreview";
import { RecipeModal } from "@/components/RecipeModal";
import { RecipeAuthGate } from "@/components/RecipeAuthGate";
import { RecipeTeaser } from "@/components/RecipeTeaser";
import { useLanguage } from "@/i18n/LanguageContext";
import type { useMenuOutputActions } from "@/hooks/useMenuOutputActions";

type MenuActions = ReturnType<typeof useMenuOutputActions>;

interface MenuModalsStackProps {
  menu: GeneratedMenu;
  input: MenuInput;
  symbol: string;
  user: User | null;
  selectedDish: Dish | null;
  setSelectedDish: MenuActions["setSelectedDish"];
  showAuthModal: boolean;
  setShowAuthModal: MenuActions["setShowAuthModal"];
  setPendingAction: MenuActions["setPendingAction"];
  showExportPdfDialog: boolean;
  setShowExportPdfDialog: MenuActions["setShowExportPdfDialog"];
  showWatermarkedPreview: boolean;
  setShowWatermarkedPreview: MenuActions["setShowWatermarkedPreview"];
  showRecipeTeaser: boolean;
  setShowRecipeTeaser: MenuActions["setShowRecipeTeaser"];
  showRecipeAuthGate: boolean;
  setShowRecipeAuthGate: MenuActions["setShowRecipeAuthGate"];
  showRefreshAuthGate: boolean;
  setShowRefreshAuthGate: MenuActions["setShowRefreshAuthGate"];
  authGate: MenuActions["authGate"];
  upgradeTriggers: MenuActions["upgradeTriggers"];
  subscription: MenuActions["subscription"];
  handleAuthFromGate: () => void;
  authorizeExport: MenuActions["authorizeExport"];
  handleAuthFromPdfPreview: () => void;
  handleAuthFromRefreshGate: () => void;
  handleGuestRegenerateFromGate: () => void;
  handleUpgradeFromTrigger: MenuActions["handleUpgradeFromTrigger"];
}

export function MenuModalsStack({
  menu,
  input,
  symbol,
  user,
  selectedDish,
  setSelectedDish,
  showAuthModal,
  setShowAuthModal,
  setPendingAction,
  showExportPdfDialog,
  setShowExportPdfDialog,
  showWatermarkedPreview,
  setShowWatermarkedPreview,
  showRecipeTeaser,
  setShowRecipeTeaser,
  showRecipeAuthGate,
  setShowRecipeAuthGate,
  showRefreshAuthGate,
  setShowRefreshAuthGate,
  authGate,
  upgradeTriggers,
  subscription,
  handleAuthFromGate,
  authorizeExport,
  handleAuthFromPdfPreview,
  handleAuthFromRefreshGate,
  handleGuestRegenerateFromGate,
  handleUpgradeFromTrigger,
}: MenuModalsStackProps) {
  const { t } = useLanguage();

  return (
    <>
      <AuthModal
        open={showAuthModal}
        onOpenChange={(open) => {
          setShowAuthModal(open);
          if (!open && !user) {
            setPendingAction(null);
          }
        }}
        onAuthenticated={() => {
          toast.success(t.messages.signedInClickSave);
        }}
      />

      <FeatureGateModal
        open={authGate.showGate}
        onOpenChange={authGate.setShowGate}
        feature={authGate.gatedFeature}
        featureMessage={
          authGate.gatedFeature ? authGate.getFeatureMessage(authGate.gatedFeature) : undefined
        }
        onSignUp={handleAuthFromGate}
        onContinueAsGuest={authGate.continueAsGuest}
      />

      <ExportPdfDialog
        open={showExportPdfDialog}
        onOpenChange={setShowExportPdfDialog}
        menu={menu}
        input={input}
        currencySymbol={symbol}
        authorizeExport={authorizeExport}
        onExportSuccess={() => {
          void subscription.refreshUsage();
        }}
      />

      <UpgradeTriggerModal
        open={upgradeTriggers.showUpgradeModal}
        onOpenChange={(open) => !open && upgradeTriggers.closeUpgradeModal()}
        context={upgradeTriggers.triggerContext}
        message={upgradeTriggers.triggerMessage}
        currentTier={subscription.subscription?.tier || "free"}
        onUpgrade={handleUpgradeFromTrigger}
        onSignUp={() => setShowAuthModal(true)}
        isGuest={!user}
      />

      <WatermarkedPdfPreview
        open={showWatermarkedPreview}
        onOpenChange={setShowWatermarkedPreview}
        menu={menu}
        input={input}
        onSignUp={handleAuthFromPdfPreview}
      />

      {selectedDish && user && !showRecipeTeaser && !showRecipeAuthGate && (
        <RecipeModal
          dish={selectedDish}
          language={input.language}
          onClose={() => setSelectedDish(null)}
        />
      )}

      {selectedDish && showRecipeAuthGate && !user && (
        <RecipeAuthGate
          dish={selectedDish}
          language={input.language}
          onClose={() => {
            setShowRecipeAuthGate(false);
            setSelectedDish(null);
          }}
          onSignUp={() => {
            setShowRecipeAuthGate(false);
            setShowAuthModal(true);
          }}
          onContinueAsGuest={() => {
            setShowRecipeAuthGate(false);
            setSelectedDish(null);
          }}
        />
      )}

      {selectedDish && showRecipeTeaser && user && (
        <RecipeTeaser
          dish={selectedDish}
          language={input.language}
          onClose={() => {
            setShowRecipeTeaser(false);
            setSelectedDish(null);
          }}
          onUpgrade={() => {
            setShowRecipeTeaser(false);
            upgradeTriggers.triggerUpgrade("recipe_access_limit", {
              targetTier: "home_chef",
            });
          }}
          onMaybeLater={() => {
            setShowRecipeTeaser(false);
            setSelectedDish(null);
          }}
        />
      )}

      <FeatureGateModal
        open={showRefreshAuthGate}
        onOpenChange={setShowRefreshAuthGate}
        feature="regenerate_menu"
        featureMessage={authGate.getFeatureMessage("regenerate_menu")}
        onSignUp={handleAuthFromRefreshGate}
        onContinueAsGuest={handleGuestRegenerateFromGate}
      />
    </>
  );
}
