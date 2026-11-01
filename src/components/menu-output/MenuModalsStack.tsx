/** ## Modification Guide: only owner recipe/export overlays and shared-save sign-in; server decides access. */
import type { User } from "@supabase/supabase-js";
import type { GeneratedMenu, MenuInput } from "@/types/menu";
import { AuthModal } from "@/components/AuthModal";
import { ExportPdfDialog } from "@/components/ExportPdfDialog";
import { PaywallModal } from "@/components/pricing";
import { RecipeModal } from "@/components/RecipeModal";
import { RecipeTeaser } from "@/components/RecipeTeaser";
import type { useMenuOutputActions } from "@/hooks/useMenuOutputActions";
import { PENDING_CLONE_KEY } from "@/lib/pendingGeneration";
import { supabase } from "@/integrations/supabase/client";
type MenuActions = ReturnType<typeof useMenuOutputActions>;
export function MenuModalsStack({
  menu,
  input,
  symbol,
  user,
  actions,
}: {
  menu: GeneratedMenu;
  input: MenuInput;
  symbol: string;
  user: User | null;
  actions: MenuActions;
}) {
  return (
    <>
      <AuthModal
        open={actions.showAuthModal}
        onOpenChange={(open) => {
          actions.setShowAuthModal(open);
          if (!open && !user) {
            // Auth can close before the parent receives the session event.
            // Do not discard Save intent in that brief signed-out render.
            void supabase.auth.getSession().then(({ data }) => {
              if (!data.session) localStorage.removeItem(PENDING_CLONE_KEY);
            });
          }
        }}
        defaultMode="signin"
      />
      <ExportPdfDialog
        open={actions.showExportPdfDialog}
        onOpenChange={actions.setShowExportPdfDialog}
        menu={menu}
        input={input}
        currencySymbol={symbol}
        menuId={actions.menuId ?? undefined}
        authorizeExport={actions.authorizeExport}
        loadRecipes={actions.loadExportRecipes}
        onExportSuccess={() => {
          void actions.subscription.refreshUsage();
        }}
      />
      <PaywallModal
        open={actions.upgradeTriggers.showUpgradeModal}
        onOpenChange={(open) => !open && actions.upgradeTriggers.closeUpgradeModal()}
        triggerId={actions.upgradeTriggers.triggerContext?.type}
        menuId={actions.menuId ?? actions.upgradeTriggers.triggerContext?.menuId ?? undefined}
        currentTier={actions.subscription.subscription?.tier || "free"}
        targetTier={actions.upgradeTriggers.triggerContext?.targetTier || "home_chef"}
        onUpgradeSubscription={actions.handleUpgradeFromTrigger}
        onPurchaseMenuPass={actions.handlePurchaseMenuPass}
      />
      {actions.selectedDish && user && !actions.showRecipeTeaser && (
        <RecipeModal
          dish={actions.selectedDish}
          language={input.language}
          onClose={() => actions.setSelectedDish(null)}
        />
      )}
      {actions.selectedDish && actions.showRecipeTeaser && user && (
        <RecipeTeaser
          dish={actions.selectedDish}
          language={input.language}
          onClose={() => {
            actions.setShowRecipeTeaser(false);
            actions.setSelectedDish(null);
          }}
          onUpgrade={() => {
            actions.setShowRecipeTeaser(false);
            actions.setSelectedDish(null);
            actions.upgradeTriggers.triggerUpgrade("recipe_access", {
              targetTier: "home_chef",
              menuId: actions.menuId ?? undefined,
            });
          }}
          onMaybeLater={() => {
            actions.setShowRecipeTeaser(false);
            actions.setSelectedDish(null);
          }}
        />
      )}
    </>
  );
}
