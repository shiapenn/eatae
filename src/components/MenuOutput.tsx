import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Info, AlertTriangle } from "lucide-react";
import { GeneratedMenu, MenuInput, CURRENCIES } from "@/types/menu";
import { RecipeModal } from "@/components/RecipeModal";
import { RecipeTeaser } from "@/components/RecipeTeaser";
import { RecipeAuthGate } from "@/components/RecipeAuthGate";
import { AuthModal } from "@/components/AuthModal";
import { ExportPdfDialog } from "@/components/ExportPdfDialog";
import { useMenuFeedback } from "@/components/MenuFeedback";
import { WatermarkedPdfPreview } from "@/components/WatermarkedPdfPreview";
import { FeatureGateModal } from "@/components/FeatureGateModal";
import { UpgradeTriggerModal } from "@/components/UpgradeTriggerModal";
import { useMenuOutputActions } from "@/hooks/useMenuOutputActions";
import { MenuDishList } from "@/components/menu-output/MenuDishList";
import { MenuActionsBar } from "@/components/menu-output/MenuActionsBar";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { User } from "@supabase/supabase-js";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type MenuStatus = "draft" | "saved";

interface MenuOutputProps {
  menu: GeneratedMenu;
  input: MenuInput;
  onRegenerate: () => void;
  user: User | null;
  isFromLibrary?: boolean;
  onMenuSaved?: () => void;
  menuId?: string;
  menuStatus?: MenuStatus;
  menuOwnerId?: string | null;
}

export function MenuOutput({
  menu,
  input,
  onRegenerate,
  user,
  isFromLibrary = false,
  onMenuSaved,
  menuId,
  menuStatus,
  menuOwnerId: _menuOwnerId,
}: MenuOutputProps) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [hoveredDish, setHoveredDish] = useState<number | null>(null);
  const [showUnsavedAlert, setShowUnsavedAlert] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);

  const actions = useMenuOutputActions({
    menu,
    input,
    user,
    onRegenerate,
    onMenuSaved,
    isFromLibrary,
    menuId,
    menuStatus,
  });
  const {
    subscription,
    authGate,
    upgradeTriggers,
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
    menuSavedThisSession,
    canSave,
    handleExportPDF,
    handleRegenerate,
    handleAuthFromRefreshGate,
    handleSaveMenu,
    handleViewRecipe,
    handleAuthFromGate,
    handleAuthFromPdfPreview,
    handleUpgradeFromTrigger,
    handleGuestRegenerateFromGate,
  } = actions;

  const feedbackState = useMenuFeedback(menuId ?? "");
  const canCollectMenuFeedback = Boolean(user && menuId);

  const currency = CURRENCIES.find((c) => c.code === input.currency);
  const symbol = currency?.symbol || "$";

  const isChinese = input.language === "cn" || input.language === "bilingual";
  const fontClass = isChinese ? "font-serif-cn" : "font-serif";

  return (
    <section className="min-h-screen py-12 sm:py-20 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        {/* Carte Blanche Header */}
        <header className="text-center mb-10 sm:mb-16 opacity-0 animate-fade-up">
          <div className="inline-block mb-3 sm:mb-4">
            <span className="text-gold text-xs sm:text-sm tracking-[0.2em] sm:tracking-[0.3em] uppercase">
              {t.menuOutput.carteBlanche}
            </span>
          </div>
          <h1
            className={cn(
              "text-3xl sm:text-4xl md:text-5xl lg:text-6xl text-charcoal mb-2 sm:mb-3 px-2",
              fontClass
            )}
          >
            {input.language === "cn" ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
          </h1>
          {input.language === "bilingual" && menu.carteBlanche.phraseCn && (
            <p className={cn("text-xl sm:text-2xl text-stone mb-2 sm:mb-3", fontClass)}>
              {menu.carteBlanche.phraseCn}
            </p>
          )}
          <p className="text-gold text-base sm:text-lg">{menu.carteBlanche.symbol}</p>
        </header>

        {/* Manifesto */}
        <div className="text-center mb-12 sm:mb-20 opacity-0 animate-fade-up stagger-1">
          <div className="border-t border-b border-stone/20 py-8 sm:py-12 px-4 sm:px-8">
            {menu.manifesto.map((line, i) => (
              <p
                key={i}
                className={cn(
                  "text-base sm:text-lg md:text-xl text-charcoal/80 italic leading-relaxed mb-2 last:mb-0",
                  fontClass
                )}
              >
                {line}
              </p>
            ))}
          </div>
        </div>

        <MenuDishList
          dishes={menu.dishes}
          language={input.language}
          symbol={symbol}
          fontClass={fontClass}
          onViewRecipe={handleViewRecipe}
        />

        {/* Total & Chef's Notes */}
        <div className="border-t border-stone/20 pt-8 sm:pt-12 opacity-0 animate-fade-up stagger-5">
          <div className="flex items-center justify-between mb-8 sm:mb-12">
            <span className="text-base sm:text-lg text-stone">{t.menuOutput.totalPerPerson}</span>
            <span className={cn("text-2xl sm:text-3xl text-charcoal", fontClass)}>
              {symbol}
              {(menu.totalCost / input.persons).toFixed(2)}
            </span>
          </div>

          {menu.chefsNotes && (
            <div className="bg-card rounded-lg p-5 sm:p-8 mb-8 sm:mb-12">
              <div className="flex items-center gap-2 mb-3 sm:mb-4">
                <Info className="w-4 h-4 text-gold" />
                <h4 className="text-xs sm:text-sm font-medium text-gold uppercase tracking-wider">
                  {t.menuOutput.chefsNotes}
                </h4>
              </div>
              <div className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                {menu.chefsNotes}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="space-y-3 sm:space-y-4 pt-6 sm:pt-8">
          <div className="flex flex-col gap-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="w-full">
                  <Button
                    variant="hero"
                    size="lg"
                    className="w-full"
                    onClick={handleSaveMenu}
                    disabled={isSaving || (!canSave && !!user)}
                  >
                    {isSaving ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    {menuSavedThisSession ? t.menuOutput.saved : t.menuOutput.saveMenu}
                  </Button>
                </div>
              </TooltipTrigger>
              {!canSave && menuSavedThisSession && (
                <TooltipContent>
                  <p>{t.menuOutput.alreadySaved}</p>
                </TooltipContent>
              )}
            </Tooltip>
            <Button
              variant="outline"
              size="lg"
              className="w-full border-stone/20 hover:border-gold font-serif gap-2"
              onClick={handleExportPDF}
            >
              <Download className="w-4 h-4" />
              {t.menuOutput.exportPdf}
            </Button>
          </div>

          <div className="flex flex-col items-center gap-4">
            {/* Icon actions row - all icons on same line */}
            <div className="flex items-center justify-center gap-2">
              {/* Menu Feedback Icons - requires auth + persisted menu */}
              {canCollectMenuFeedback && (
                <MenuFeedbackIcons
                  rating={feedbackState.rating}
                  onRatingClick={feedbackState.handleRatingClick}
                />
              )}
              <ShareMenuPopover menu={menu} input={input} menuId={menuId} />
              {/* Refresh button - hidden when saved for authenticated users */}
              {!(user && menuSavedThisSession) && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={cn("w-10 h-10", "text-stone hover:text-gold hover:bg-gold/5")}
                      onClick={handleRegenerate}
                      disabled={isRegenerating}
                    >
                      {isRegenerating ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-5 h-5" />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{t.menuOutput.regenerateHint}</p>
                  </TooltipContent>
                </Tooltip>
              )}
            </div>

            {/* Feedback Module - positioned below the icons row */}
            {canCollectMenuFeedback && (
              <FeedbackModule
                show={feedbackState.showFeedbackModule}
                onClose={feedbackState.handleCloseFeedbackModule}
                selectedReason={feedbackState.selectedReason}
                onReasonChange={feedbackState.setSelectedReason}
                otherText={feedbackState.otherText}
                onOtherTextChange={feedbackState.setOtherText}
                onSubmit={feedbackState.handleSubmitFeedback}
              />
            )}
          </div>
        </div>

        <footer className="text-center mt-12 sm:mt-20 pt-8 sm:pt-12 border-t border-stone/10">
          <p className="text-xs text-stone">
            {t.menuOutput.footerGenerated} {"\u2022"} {input.location} {"\u2022"}{" "}
            {new Date(input.date).toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
        </footer>
      </div>

      {/* Auth Modal */}
      <AuthModal
        open={showAuthModal}
        onOpenChange={(open) => {
          setShowAuthModal(open);
          if (!open && !user) {
            // User closed auth modal without signing in
            setPendingAction(null);
          }
        }}
        onAuthenticated={() => {
          toast.success(t.messages.signedInClickSave);
        }}
      />

      {/* Feature Gate Modal (for save menu) */}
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

      {/* PDF Export - Full version for authenticated users */}
      <ExportPdfDialog
        open={showExportPdfDialog}
        onOpenChange={setShowExportPdfDialog}
        menu={menu}
        input={input}
        currencySymbol={symbol}
        onExportSuccess={() => subscription.incrementPdfExport()}
      />

      {/* Upgrade Trigger Modal */}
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

      {/* Watermarked PDF Preview - For unauthenticated users */}
      <WatermarkedPdfPreview
        open={showWatermarkedPreview}
        onOpenChange={setShowWatermarkedPreview}
        menu={menu}
        input={input}
        onSignUp={handleAuthFromPdfPreview}
      />

      {/* Recipe Modal - Full version for paid tier users */}
      {selectedDish &&
        user &&
        !showRecipeTeaser &&
        !showRecipeAuthGate &&
        subscription.canViewFullRecipes() && (
          <RecipeModal dish={selectedDish} onClose={() => setSelectedDish(null)} />
        )}

      {/* Recipe Auth Gate - For unauthenticated users (no recipe content shown) */}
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

      {/* Recipe Teaser - For authenticated free tier users (teaser content + upgrade banner) */}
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

      {/* Refresh Auth Gate - For unauthenticated users */}
      <FeatureGateModal
        open={showRefreshAuthGate}
        onOpenChange={setShowRefreshAuthGate}
        feature="regenerate_menu"
        featureMessage={authGate.getFeatureMessage("regenerate_menu")}
        onSignUp={handleAuthFromRefreshGate}
        onContinueAsGuest={handleGuestRegenerateFromGate}
      />

      {/* Unsaved changes alert */}
      <AlertDialog open={showUnsavedAlert} onOpenChange={setShowUnsavedAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-gold" />
              {t.unsavedAlert.title}
            </AlertDialogTitle>
            <AlertDialogDescription>{t.unsavedAlert.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingNavigation(null)}>
              {t.unsavedAlert.stay}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingNavigation) {
                  navigate(pendingNavigation);
                }
                setShowUnsavedAlert(false);
              }}
            >
              {t.unsavedAlert.leave}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
