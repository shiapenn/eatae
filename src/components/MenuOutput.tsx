import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, RefreshCw, Info, BookOpen, Loader2, Save, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GeneratedMenu, MenuInput, CURRENCIES, Dish } from '@/types/menu';
import { RecipeModal } from '@/components/RecipeModal';
import { RecipeTeaser } from '@/components/RecipeTeaser';
import { RecipeAuthGate } from '@/components/RecipeAuthGate';
import { ShareMenuPopover } from '@/components/ShareMenuPopover';
import { AuthModal } from '@/components/AuthModal';
import { ExportPdfDialog } from '@/components/ExportPdfDialog';
import { useMenuFeedback, MenuFeedbackIcons, FeedbackModule } from '@/components/MenuFeedback';
import { WatermarkedPdfPreview } from '@/components/WatermarkedPdfPreview';
import { FeatureGateModal } from '@/components/FeatureGateModal';
import { UpgradeTriggerModal } from '@/components/UpgradeTriggerModal';
import { useAuthGate, GatedFeature } from '@/hooks/useAuthGate';
import { useSubscription } from '@/hooks/useSubscription';
import { useUpgradeTriggers } from '@/hooks/useUpgradeTriggers';
import { useStripeSubscription } from '@/hooks/useStripeSubscription';
import { cn } from '@/lib/utils';
import { normalizeGeneratedMenuPricing } from '@/lib/menuPricing';
import { clearPendingMenuSave, setPendingMenuSave } from '@/lib/pendingMenuSave';
import { toast } from 'sonner';
import { User } from '@supabase/supabase-js';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { supabase } from '@/integrations/supabase/client';
import { useLanguage } from '@/i18n/LanguageContext';
import { SubscriptionTier } from '@/types/subscription';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type MenuStatus = 'draft' | 'saved';

interface MenuOutputProps {
  menu: GeneratedMenu;
  input: MenuInput;
  onRegenerate: () => void;
  user: User | null;
  isFromLibrary?: boolean;
  onMenuSaved?: () => void;
  // New props for shared menu support
  menuId?: string;
  menuStatus?: MenuStatus;
  menuOwnerId?: string | null;
}

export function MenuOutput({ menu: rawMenu, input, onRegenerate, user, isFromLibrary = false, onMenuSaved, menuId, menuStatus, menuOwnerId }: MenuOutputProps) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const authGate = useAuthGate();
  const subscription = useSubscription(user);
  const upgradeTriggers = useUpgradeTriggers();
  const { createCheckout } = useStripeSubscription(user);

  // Normalize pricing so dish costs align with {budget per person × guests}.
  const menu = normalizeGeneratedMenuPricing(rawMenu, input);
  const [hoveredDish, setHoveredDish] = useState<number | null>(null);
  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [showRecipeTeaser, setShowRecipeTeaser] = useState(false);
  const [showRecipeAuthGate, setShowRecipeAuthGate] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showExportPdfDialog, setShowExportPdfDialog] = useState(false);
  const [showWatermarkedPreview, setShowWatermarkedPreview] = useState(false);
  const [showUnsavedAlert, setShowUnsavedAlert] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);
  const [showProHostLimitDialog, setShowProHostLimitDialog] = useState(false);
  const [showRefreshAuthGate, setShowRefreshAuthGate] = useState(false);
  
  // Track intended action after authentication
  const [pendingAction, setPendingAction] = useState<GatedFeature | null>(null);
  
  // Track if menu has unsaved changes (new generation or regeneration)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(!isFromLibrary);
  const [menuSavedThisSession, setMenuSavedThisSession] = useState(isFromLibrary);
  
  // Menu feedback requires a real persisted menu UUID (FK to saved_menus)
  // If menuId isn't available yet, we hide the module to avoid silent write failures.
  const feedbackState = useMenuFeedback(menuId ?? "");
  const canCollectMenuFeedback = Boolean(user && menuId);


  const currency = CURRENCIES.find(c => c.code === input.currency);
  const symbol = currency?.symbol || '$';

  // Check if using Chinese language
  const isChinese = input.language === 'cn' || input.language === 'bilingual';
  const fontClass = isChinese ? 'font-serif-cn' : 'font-serif';

  // Handle post-authentication action completion
  useEffect(() => {
    if (user && pendingAction) {
      // User just authenticated, complete the pending action
      const action = pendingAction;
      setPendingAction(null);
      
      switch (action) {
        case 'view_recipe':
          if (selectedDish) {
            setShowRecipeAuthGate(false);
            // Check if new user is free tier - show teaser, otherwise show full
            const tier = subscription.subscription?.tier || 'free';
            if (tier === 'free') {
              setShowRecipeTeaser(true);
            } else {
              setShowRecipeTeaser(false);
              // Recipe modal will show since user has full access
            }
          }
          break;
        case 'save_menu':
          performSave(user.id);
          break;
        case 'export_pdf':
          setShowWatermarkedPreview(false);
          setShowExportPdfDialog(true);
          break;
      }
    }
  }, [user, pendingAction, subscription.subscription?.tier]);

  // Prompt user before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && !menuSavedThisSession) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges, menuSavedThisSession]);

  const handleExportPDF = () => {
    if (!user) {
      // Show watermarked preview for unauthenticated users
      setShowWatermarkedPreview(true);
      setPendingAction('export_pdf');
      return;
    }

    // Check PDF export limit for authenticated users
    if (subscription.usage && subscription.limits) {
      const currentTier = subscription.subscription?.tier || 'free';
      if (upgradeTriggers.checkPdfExportLimit(subscription.usage, subscription.limits, currentTier)) {
        // Pro Host users see a different dialog (no upgrade suggestion)
        if (currentTier === 'pro_host') {
          setShowProHostLimitDialog(true);
          return;
        }
        const targetTier = upgradeTriggers.getTargetTier('pdf_export_limit', currentTier);
        upgradeTriggers.triggerUpgrade(
          currentTier === 'home_chef' ? 'pdf_capacity_reached' : 'pdf_export_limit',
          { targetTier }
        );
        return;
      }
    }

    setShowExportPdfDialog(true);
  };

  const handleRegenerate = () => {
    // Unauthenticated users: Show auth gate
    if (!user) {
      setShowRefreshAuthGate(true);
      setPendingAction('regenerate_menu');
      return;
    }

    // Authenticated users: Check if menu is already saved (gray out)
    if (menuSavedThisSession) {
      return; // Button should be disabled, but double-check
    }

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
      // Trigger auth gate for save menu
      authGate.triggerGate('save_menu');
      setPendingAction('save_menu');
      setPendingMenuSave({ menu, input, createdAt: Date.now() });
      return;
    }

    // Check saved menus limit for authenticated users
    if (subscription.usage && subscription.limits) {
      const currentTier = subscription.subscription?.tier || 'free';
      if (upgradeTriggers.checkSavedMenusLimit(subscription.usage, subscription.limits, currentTier)) {
        const targetTier = upgradeTriggers.getTargetTier('saved_menus_limit', currentTier);
        upgradeTriggers.triggerUpgrade(
          currentTier === 'home_chef' ? 'saved_menus_capacity' : 'saved_menus_limit',
          { targetTier }
        );
        return;
      }
    }

    await performSave(user.id);
  };

  const performSave = async (userId: string) => {
    setIsSaving(true);
    try {
      // If we have a menuId and menuStatus is 'draft', update instead of insert (claim the menu)
      if (menuId && menuStatus === 'draft') {
        const { error } = await supabase
          .from('saved_menus')
          .update({
            user_id: userId,
            status: 'saved' as const,
          })
          .eq('id', menuId);

        if (error) throw error;
      } else {
        // Normal insert for new menus
        const { error } = await supabase
          .from('saved_menus')
          .insert({
            user_id: userId,
            menu_name: menu.carteBlanche.phrase,
            carte_blanche_phrase: menu.carteBlanche.phrase,
            carte_blanche_symbol: menu.carteBlanche.symbol,
            dining_date: input.date,
            diners: input.persons,
            location: input.location,
            budget: input.budget,
            currency: input.currency,
            menu_data: menu as any,
            input_data: input as any,
            status: 'saved' as const,
          } as any);

        if (error) throw error;
      }

      // Track saved menus usage
      await subscription.incrementSavedMenus();

      clearPendingMenuSave();
      setHasUnsavedChanges(false);
      setMenuSavedThisSession(true);
      onMenuSaved?.();
      
      toast.success(t.messages.menuSaved, {
        action: {
          label: t.messages.viewMenu,
          onClick: () => navigate('/menu'),
        },
      });
    } catch (error) {
      console.error('Error saving menu:', error);
      toast.error(t.messages.failedToSaveMenu);
    } finally {
      setIsSaving(false);
    }
  };

  const handleViewRecipe = (dish: Dish) => {
    setSelectedDish(dish);
    
    if (!user) {
      // Unauthenticated users: Show auth gate (no recipe content at all)
      setShowRecipeAuthGate(true);
      setShowRecipeTeaser(false);
      setPendingAction('view_recipe');
      return;
    }

    // Check if authenticated user can view full recipes (based on tier)
    const currentTier = subscription.subscription?.tier || 'free';
    if (currentTier === 'free') {
      // Free tier authenticated users: Show teaser with upgrade banner
      setShowRecipeTeaser(true);
      setShowRecipeAuthGate(false);
      return;
    }
    
    // Paid tier users: Show full recipe modal (handled by rendering logic below)
    setShowRecipeTeaser(false);
    setShowRecipeAuthGate(false);
  };

  const handleAuthFromGate = () => {
    authGate.setShowGate(false);
    setShowAuthModal(true);
  };

  const handleAuthFromTeaser = () => {
    setShowRecipeTeaser(false);
    setShowAuthModal(true);
  };

  const handleAuthFromPdfPreview = () => {
    setShowWatermarkedPreview(false);
    setShowAuthModal(true);
  };

  // Handle upgrade from trigger modal
  const handleUpgradeFromTrigger = async (tier: SubscriptionTier, isAnnual: boolean) => {
    if (tier !== 'free') {
      await createCheckout(tier, isAnnual ? 'annual' : 'monthly');
    }
  };

  // Check if save button should be enabled
  const canSave = hasUnsavedChanges && !menuSavedThisSession;


  return (
    <section className="min-h-screen py-12 sm:py-20 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        {/* Carte Blanche Header */}
        <header className="text-center mb-10 sm:mb-16 opacity-0 animate-fade-up">
          <div className="inline-block mb-3 sm:mb-4">
            <span className="text-gold text-xs sm:text-sm tracking-[0.2em] sm:tracking-[0.3em] uppercase">{t.menuOutput.carteBlanche}</span>
          </div>
          <h1 className={cn("text-3xl sm:text-4xl md:text-5xl lg:text-6xl text-charcoal mb-2 sm:mb-3 px-2", fontClass)}>
            {input.language === 'cn' ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
          </h1>
          {input.language === 'bilingual' && menu.carteBlanche.phraseCn && (
            <p className={cn("text-xl sm:text-2xl text-stone mb-2 sm:mb-3", fontClass)}>{menu.carteBlanche.phraseCn}</p>
          )}
          <p className="text-gold text-base sm:text-lg">{menu.carteBlanche.symbol}</p>
        </header>

        {/* Manifesto */}
        <div className="text-center mb-12 sm:mb-20 opacity-0 animate-fade-up stagger-1">
          <div className="border-t border-b border-stone/20 py-8 sm:py-12 px-4 sm:px-8">
            {menu.manifesto.map((line, i) => (
              <p
                key={i}
                className={cn("text-base sm:text-lg md:text-xl text-charcoal/80 italic leading-relaxed mb-2 last:mb-0", fontClass)}
              >
                {line}
              </p>
            ))}
          </div>
        </div>

        {/* Dishes */}
        <div className="space-y-8 sm:space-y-12 mb-12 sm:mb-20">
          {menu.dishes.map((dish, index) => (
            <article
              key={index}
              className={cn(
                "group relative opacity-0 animate-fade-up",
                `stagger-${index + 2}`
              )}
              onMouseEnter={() => setHoveredDish(index)}
              onMouseLeave={() => setHoveredDish(null)}
            >
              {/* Dish number - hidden on mobile */}
              <div className={cn("absolute -left-4 md:-left-12 top-0 text-5xl sm:text-6xl text-stone-light/50 hidden sm:block", fontClass)}>
                {String(index + 1).padStart(2, '0')}
              </div>

              <div className="pl-0 sm:pl-8 md:pl-0">
                {/* Mobile dish number */}
                <span className={cn("text-stone-light/50 text-sm mb-1 block sm:hidden", fontClass)}>
                  {String(index + 1).padStart(2, '0')}
                </span>
                
                {/* Name & Price */}
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between mb-2 sm:mb-3 gap-1 sm:gap-4">
                  <div className="flex-1 min-w-0">
                    <h3
                      className={cn(
                        "text-xl sm:text-2xl md:text-3xl text-charcoal group-hover:text-gold transition-colors",
                        fontClass,
                        input.language === 'cn' && "sm:whitespace-nowrap sm:overflow-hidden sm:text-ellipsis"
                      )}
                    >
                      {input.language === 'cn' && dish.nameCn ? dish.nameCn : dish.name}
                    </h3>
                    {input.language === 'bilingual' && dish.nameCn && (
                      <p className={cn("text-base sm:text-lg text-stone mt-1", fontClass)}>{dish.nameCn}</p>
                    )}
                  </div>
                  <span className={cn("text-lg sm:text-xl text-gold flex-shrink-0", fontClass)}>
                    {symbol}{dish.cost}
                  </span>
                </div>

                {/* Intro */}
                <p className="text-sm sm:text-base text-muted-foreground leading-relaxed mb-3 sm:mb-4">{dish.intro}</p>

                {/* View Recipe Button */}
                {dish.recipe && (
                  <Button variant="hero" size="sm" onClick={() => handleViewRecipe(dish)} className="mb-3 sm:mb-4 w-full sm:w-auto gap-2">
                    <BookOpen className="w-4 h-4" />
                    {t.menuOutput.viewRecipe}
                  </Button>
                )}

                {/* Hover details */}
                <div
                  className={cn(
                    "overflow-hidden transition-all duration-300",
                    hoveredDish === index ? "max-h-40 opacity-100" : "max-h-0 opacity-0"
                  )}
                >
                  <div className="flex flex-col gap-2 text-xs text-stone border-t border-stone/10 pt-4 mt-4">
                    {dish.harvestCoords && (
                      <span className="flex items-start gap-2">
                        <span className="text-gold flex-shrink-0">{'\u25C9'}</span>
                        <span>{dish.harvestCoords}</span>
                      </span>
                    )}
                    {dish.harvestTime && (
                      <span className="flex items-start gap-2">
                        <span className="text-gold flex-shrink-0">{'\u25C9'}</span>
                        <span>{dish.harvestTime}</span>
                      </span>
                    )}
                    {dish.flavorMolecule && (
                      <span className="flex items-start gap-2">
                        <span className="text-gold flex-shrink-0">{'\u25C9'}</span>
                        <span>{dish.flavorMolecule}</span>
                      </span>
                    )}
                    {dish.unitCost && (
                      <span className="flex items-start gap-2">
                        <span className="text-gold flex-shrink-0">{'\u25C9'}</span>
                        <span>{dish.unitCost}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Total & Chef's Notes */}
        <div className="border-t border-stone/20 pt-8 sm:pt-12 opacity-0 animate-fade-up stagger-5">
          <div className="flex items-center justify-between mb-8 sm:mb-12">
            <span className="text-base sm:text-lg text-stone">{t.menuOutput.totalPerPerson}</span>
            <span className={cn("text-2xl sm:text-3xl text-charcoal", fontClass)}>
              {symbol}{(menu.totalCost / input.persons).toFixed(2)}
            </span>
          </div>

          {menu.chefsNotes && (
            <div className="bg-card rounded-lg p-5 sm:p-8 mb-8 sm:mb-12">
              <div className="flex items-center gap-2 mb-3 sm:mb-4">
                <Info className="w-4 h-4 text-gold" />
                <h4 className="text-xs sm:text-sm font-medium text-gold uppercase tracking-wider">{t.menuOutput.chefsNotes}</h4>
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
                    {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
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
                      className={cn(
                        "w-10 h-10",
                        "text-stone hover:text-gold hover:bg-gold/5"
                      )}
                      onClick={handleRegenerate}
                      disabled={isRegenerating}
                    >
                      {isRegenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <RefreshCw className="w-5 h-5" />}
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
            {t.menuOutput.footerGenerated} {'\u2022'} {input.location} {'\u2022'}{' '}
            {new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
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
        featureMessage={authGate.gatedFeature ? authGate.getFeatureMessage(authGate.gatedFeature) : undefined}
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
        currentTier={subscription.subscription?.tier || 'free'}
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
      {selectedDish && user && !showRecipeTeaser && !showRecipeAuthGate && subscription.canViewFullRecipes() && (
        <RecipeModal 
          dish={selectedDish} 
          onClose={() => setSelectedDish(null)} 
        />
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
            upgradeTriggers.triggerUpgrade('recipe_access_limit', {
              targetTier: 'home_chef',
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
        featureMessage={authGate.getFeatureMessage('regenerate_menu')}
        onSignUp={handleAuthFromRefreshGate}
        onContinueAsGuest={() => {
          setShowRefreshAuthGate(false);
          // Allow guest to regenerate
          setIsRegenerating(true);
          setHasUnsavedChanges(true);
          setMenuSavedThisSession(false);
          onRegenerate();
        }}
      />

      {/* Pro Host PDF Limit Dialog - Shows when Pro Host reaches 30 PDF limit */}
      <AlertDialog open={showProHostLimitDialog} onOpenChange={setShowProHostLimitDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-2xl text-charcoal">
              {t.upgradeTriggers?.proHostPdfLimit?.title || "Oops! You've used all your credits for this week."}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-stone">
              {t.upgradeTriggers?.proHostPdfLimit?.description || "Don't worry, take it slow! Your credits will reset every Monday at 12am UTC. You've got this, just check back next week!"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setShowProHostLimitDialog(false)}>
              {t.upgradeTriggers?.proHostPdfLimit?.cta || "Got it!"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Unsaved changes alert */}
      <AlertDialog open={showUnsavedAlert} onOpenChange={setShowUnsavedAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-gold" />
              {t.unsavedAlert.title}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t.unsavedAlert.description}
            </AlertDialogDescription>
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
