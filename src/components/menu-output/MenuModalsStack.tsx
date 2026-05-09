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

// Loose hook return shapes — kept narrow on purpose to avoid coupling to
// implementation details of useMenuOutputActions.
interface AuthGateState {
  showGate: boolean;
  setShowGate: (open: boolean) => void;
  gatedFeature: string | null;
  getFeatureMessage: (feature: string) => string | undefined;
  continueAsGuest: () => void;
}

interface UpgradeTriggersState {
  showUpgradeModal: boolean;
  closeUpgradeModal: () => void;
  triggerContext: string | null;
  triggerMessage: string | null;
  triggerUpgrade: (context: string, opts: { targetTier: string }) => void;
}

interface SubscriptionState {
  subscription?: { tier?: string } | null;
  incrementPdfExport: () => void;
  canViewFullRecipes: () => boolean;
}

interface MenuModalsStackProps {
  menu: GeneratedMenu;
  input: MenuInput;
  symbol: string;
  user: User | null;
  selectedDish: Dish | null;
  setSelectedDish: (d: Dish | null) => void;
  showAuthModal: boolean;
  setShowAuthModal: (open: boolean) => void;
  setPendingAction: (action: unknown) => void;
  showExportPdfDialog: boolean;
  setShowExportPdfDialog: (open: boolean) => void;
  showWatermarkedPreview: boolean;
  setShowWatermarkedPreview: (open: boolean) => void;
  showRecipeTeaser: boolean;
  setShowRecipeTeaser: (open: boolean) => void;
  showRecipeAuthGate: boolean;
  setShowRecipeAuthGate: (open: boolean) => void;
  showRefreshAuthGate: boolean;
  setShowRefreshAuthGate: (open: boolean) => void;
  authGate: AuthGateState;
  upgradeTriggers: UpgradeTriggersState;
  subscription: SubscriptionState;
  handleAuthFromGate: () => void;
  handleAuthFromPdfPreview: () => void;
  handleAuthFromRefreshGate: () => void;
  handleGuestRegenerateFromGate: () => void;
  handleUpgradeFromTrigger: () => void;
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
        onExportSuccess={() => subscription.incrementPdfExport()}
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

      {selectedDish &&
        user &&
        !showRecipeTeaser &&
        !showRecipeAuthGate &&
        subscription.canViewFullRecipes() && (
          <RecipeModal dish={selectedDish} onClose={() => setSelectedDish(null)} />
        )}

      {selectedDish && showRecipeAuthGate && !user && (
        <RecipeAuthGate
          dish={selectedDish}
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
