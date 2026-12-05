/**
 * Unified PaywallModal
 *
 * Implements the centralized monetization paywall supporting all 6 triggers
 * and 3 offer toggle permutations (both on, Menu Pass only, subscription only).
 *
 * Requirements:
 * - Triggers: premium_equipment, complex_preferences, menu_generation_limit,
 *   recipe_access, pdf_export, pdf_limit.
 * - Premium options & generation limits never offer Menu Pass.
 * - When subscription is disabled, premium options show locked (no buy button)
 *   and generation limits show a reset countdown.
 * - Dual-offer triggers (recipe_access, pdf_export, pdf_limit) offer Menu Pass (price from settings)
 *   and Subscription upgrade when both are enabled.
 */

import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Check,
  Sparkles,
  Crown,
  Zap,
  Lock,
  Clock,
  FileText,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { useMonetizationSettings } from "@/hooks/useMonetizationSettings";
import {
  SubscriptionTier,
  getTierConfig,
  getMonthlyEquivalent,
  PLAN_PRICE_CURRENCY,
} from "@/types/subscription";
import { cn } from "@/lib/utils";
import { fillCopy, formatMoney } from "@/lib/localeFormat";
import { REFUND_WINDOW_DAYS } from "@/lib/refundEligibility";
import { planCopyValues } from "@/i18n/planCopy";

export type PaywallTriggerType =
  | "premium_equipment"
  | "complex_preferences"
  | "menu_generation_limit"
  | "recipe_access"
  | "pdf_export"
  | "pdf_limit"
  // Legacy aliases mapped automatically:
  | "recipe_access_limit"
  | "pdf_export_limit"
  | "pdf_capacity_reached"
  | "saved_menus_limit"
  | "saved_menus_capacity"
  | "power_user_detection"
  | "professional_pattern";

export interface PaywallModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerId?: PaywallTriggerType | string;
  menuId?: string;
  currentTier?: SubscriptionTier;
  targetTier?: SubscriptionTier;
  onUpgradeSubscription?: (tier: SubscriptionTier, isAnnual: boolean) => void | Promise<void>;
  onPurchaseMenuPass?: (menuId?: string) => void | Promise<void>;
  /** Test or admin preview overrides */
  previewOverrides?: {
    menuPassEnabled?: boolean;
    subscriptionEnabled?: boolean;
    menuPassPriceCents?: number;
    title?: string;
    description?: string;
    cta?: string;
  };
}

function normalizeTriggerId(id?: string): string {
  if (!id) return "recipe_access";
  if (id === "recipe_access_limit") return "recipe_access";
  if (id === "pdf_export_limit") return "pdf_export";
  if (id === "pdf_capacity_reached") return "pdf_limit";
  if (id === "saved_menus_limit" || id === "saved_menus_capacity") return "pdf_limit";
  return id;
}

const TRIGGER_ICONS: Record<string, React.ReactNode> = {
  premium_equipment: <Zap className="w-5 h-5" />,
  complex_preferences: <Sparkles className="w-5 h-5" />,
  menu_generation_limit: <Zap className="w-5 h-5" />,
  recipe_access: <Sparkles className="w-5 h-5" />,
  pdf_export: <FileText className="w-5 h-5" />,
  pdf_limit: <Crown className="w-5 h-5" />,
};

export function PaywallModal({
  open,
  onOpenChange,
  triggerId: rawTriggerId,
  menuId,
  currentTier = "free",
  targetTier: propTargetTier,
  onUpgradeSubscription,
  onPurchaseMenuPass,
  previewOverrides,
}: PaywallModalProps) {
  const { language, t } = useLanguage();
  const copy = t.paywallOffer;
  const lang = language === "zh" ? "zh" : "en";
  const settings = useMonetizationSettings();

  const [isAnnual, setIsAnnual] = useState(true);
  const [pendingAction, setPendingAction] = useState<"menu_pass" | "subscription" | null>(null);
  const inFlightRef = useRef(false);
  const isBusy = pendingAction !== null;

  const triggerId = normalizeTriggerId(rawTriggerId);

  // Settings with preview overrides
  const menuPassEnabled = previewOverrides?.menuPassEnabled ?? settings.menuPassEnabled;
  const subscriptionEnabled = previewOverrides?.subscriptionEnabled ?? settings.subscriptionEnabled;
  const menuPassPriceCents = previewOverrides?.menuPassPriceCents ?? settings.menuPassPriceCents;
  const money = (amount: number) => formatMoney(amount, PLAN_PRICE_CURRENCY, language);
  const menuPassFormattedPrice = money(menuPassPriceCents / 100);

  const allowedOffers = settings.getTriggerOffers(triggerId);

  // Target tier determination
  const targetTier: SubscriptionTier =
    propTargetTier || (currentTier === "home_chef" ? "pro_host" : "home_chef");
  const targetConfig = getTierConfig(targetTier);
  const tierName = targetTier === "pro_host" ? t.pricing.tiers.proHost : t.pricing.tiers.homeChef;

  // Permutation flags
  const showMenuPass = menuPassEnabled && allowedOffers.includes("menu_pass");
  const showSubscription =
    subscriptionEnabled && allowedOffers.includes("subscription") && currentTier !== "pro_host";

  // Copy strings with placeholder formatting
  // Saved (admin-editable) copy uses placeholders; plan numbers always come from plan data.
  const rawCopy = settings.getTriggerCopy(triggerId, lang);
  const copyValues = {
    ...planCopyValues(language),
    price: menuPassFormattedPrice,
    tier: tierName,
    limit: targetConfig.limits.weeklyMenuLimit,
  };
  const title = previewOverrides?.title || fillCopy(rawCopy.title, copyValues);
  const description = previewOverrides?.description || fillCopy(rawCopy.description, copyValues);

  const cta = previewOverrides?.cta || rawCopy.cta;

  // Handle actions with single-flight guard so rapid/concurrent clicks cannot double-fire checkout
  const handleMenuPassClick = async () => {
    if (!onPurchaseMenuPass || inFlightRef.current) return;
    inFlightRef.current = true;
    setPendingAction("menu_pass");
    try {
      await onPurchaseMenuPass(menuId);
    } finally {
      inFlightRef.current = false;
      setPendingAction(null);
    }
  };

  const handleSubscriptionClick = async () => {
    if (!onUpgradeSubscription || inFlightRef.current) return;
    inFlightRef.current = true;
    setPendingAction("subscription");
    try {
      await onUpgradeSubscription(targetTier, isAnnual);
    } finally {
      inFlightRef.current = false;
      setPendingAction(null);
    }
  };

  // Case A: Subscription-only trigger when Subscription is disabled (e.g. premium_equipment, complex_preferences)
  const isLockedSubscriptionFeature =
    !showSubscription &&
    !showMenuPass &&
    (triggerId === "premium_equipment" || triggerId === "complex_preferences");

  if (isLockedSubscriptionFeature) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="text-center sm:text-left">
            <div className="mx-auto sm:mx-0 w-12 h-12 rounded-full bg-stone/10 flex items-center justify-center text-charcoal mb-4">
              <Lock className="w-6 h-6 text-stone" />
            </div>
            <DialogTitle className="font-serif text-2xl text-charcoal">
              {copy.lockedTitle}
            </DialogTitle>
            <DialogDescription className="text-stone">{copy.lockedBody}</DialogDescription>
          </DialogHeader>
          <div className="pt-4">
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              onClick={() => onOpenChange(false)}
            >
              {copy.understood}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // Case B: Generation limit reached when Subscription is disabled
  const isGenerationLimitNoSub =
    triggerId === "menu_generation_limit" && !showSubscription && !showMenuPass;

  if (isGenerationLimitNoSub) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="text-center sm:text-left">
            <div className="mx-auto sm:mx-0 w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center text-charcoal mb-4">
              <Clock className="w-6 h-6 text-gold" />
            </div>
            <DialogTitle className="font-serif text-2xl text-charcoal">
              {copy.limitTitle}
            </DialogTitle>
            <DialogDescription className="text-stone">{copy.limitBody}</DialogDescription>
          </DialogHeader>
          <div className="pt-4">
            <Button variant="hero" size="lg" className="w-full" onClick={() => onOpenChange(false)}>
              {copy.gotIt}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // Case C: Top-tier subscriber hit quota (pdf_limit at pro_host)
  const isProHostLimit = currentTier === "pro_host" && triggerId === "pdf_limit";
  if (isProHostLimit && !showMenuPass) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="text-center sm:text-left">
            <div className="mx-auto sm:mx-0 w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center text-charcoal mb-4">
              <Clock className="w-6 h-6 text-gold" />
            </div>
            <DialogTitle className="font-serif text-2xl text-charcoal">
              {copy.pdfLimitTitle}
            </DialogTitle>
            <DialogDescription className="text-stone">
              {fillCopy(copy.pdfLimitBody, { pdfs: targetConfig.limits.weeklyPdfLimit })}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-4">
            <Button variant="hero" size="lg" className="w-full" onClick={() => onOpenChange(false)}>
              {copy.gotIt}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // Calculate subscription pricing
  const monthlyPrice = targetConfig.monthlyPrice;
  const annualPrice = targetConfig.annualPrice;
  const monthlyEquivalent = getMonthlyEquivalent(annualPrice);
  const savingsPercent = targetConfig.annualSavingsPercent;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "max-h-content-viewport overflow-y-auto",
          showMenuPass && showSubscription ? "sm:max-w-2xl" : "sm:max-w-md"
        )}
      >
        <DialogHeader className="text-center sm:text-left">
          <div className="mx-auto sm:mx-0 w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center text-foreground mb-4">
            {TRIGGER_ICONS[triggerId] || <Sparkles className="w-6 h-6 text-gold" />}
          </div>
          <DialogTitle className="font-serif text-2xl text-charcoal">{title}</DialogTitle>
          <DialogDescription className="text-stone">{description}</DialogDescription>
        </DialogHeader>

        {/* Both offers available: Dual choice grid */}
        {showMenuPass && showSubscription && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            {/* Offer 1: Menu Pass */}
            <div className="rounded-lg border border-gold/30 bg-gold/5 p-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider font-semibold text-gold">
                    {copy.oneTimeUnlock}
                  </span>
                  <span className="text-lg font-serif font-bold text-charcoal">
                    {menuPassFormattedPrice}
                  </span>
                </div>
                <h3 className="font-serif text-lg text-charcoal">{copy.purchaseMenuTitle}</h3>
                <p className="text-xs text-stone">{copy.purchaseMenuBody}</p>
                <ul className="space-y-2 text-xs text-charcoal/80 pt-2">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>{copy.fullRecipesAllDishes}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>{copy.vectorPdf}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>{copy.permanentNoRecurring}</span>
                  </li>
                </ul>
              </div>

              <div className="pt-5">
                <Button
                  variant="hero"
                  className="w-full gap-1.5"
                  disabled={isBusy}
                  data-loading={pendingAction === "menu_pass" ? "true" : undefined}
                  aria-busy={pendingAction === "menu_pass" ? true : undefined}
                  onClick={() => void handleMenuPassClick()}
                >
                  {pendingAction === "menu_pass" ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                      <span>{t.common?.processing}</span>
                    </>
                  ) : (
                    <>
                      <span>{fillCopy(copy.buyMenuPass, { price: menuPassFormattedPrice })}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Offer 2: Subscription Upgrade */}
            <div className="rounded-lg border border-stone/20 bg-card p-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider font-semibold text-charcoal">
                    {copy.allInclusive}
                  </span>
                  <span className="text-lg font-serif font-bold text-charcoal">
                    {money(isAnnual ? annualPrice : monthlyPrice)}
                    <span className="text-xs font-normal text-stone">
                      /{isAnnual ? copy.perYearShort : copy.perMonthShort}
                    </span>
                  </span>
                </div>
                <h3 className="font-serif text-lg text-charcoal">
                  {fillCopy(copy.upgradeTo, { tier: tierName })}
                </h3>
                <p className="text-xs text-stone">{copy.subscriptionBody}</p>
                <ul className="space-y-2 text-xs text-charcoal/80 pt-2">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>
                      {fillCopy(copy.menusPerWeek, { menus: targetConfig.limits.weeklyMenuLimit })}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>
                      {fillCopy(copy.pdfsPerWeek, { pdfs: targetConfig.limits.weeklyPdfLimit })}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>{copy.proMethods}</span>
                  </li>
                </ul>
              </div>

              <div className="pt-5 space-y-2">
                <div className="flex items-center justify-center gap-2 pb-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setIsAnnual(false)}
                    className={cn(
                      "px-2.5 py-1 text-xs rounded-full transition-colors",
                      !isAnnual
                        ? "bg-primary text-primary-foreground font-medium"
                        : "text-stone hover:text-charcoal"
                    )}
                  >
                    {copy.monthly}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setIsAnnual(true)}
                    className={cn(
                      "px-2.5 py-1 text-xs rounded-full transition-colors",
                      isAnnual
                        ? "bg-primary text-primary-foreground font-medium"
                        : "text-stone hover:text-charcoal"
                    )}
                  >
                    {fillCopy(copy.annualSave, { percent: savingsPercent })}
                  </button>
                </div>
                <Button
                  variant="outline"
                  className="w-full gap-1.5"
                  disabled={isBusy}
                  data-loading={pendingAction === "subscription" ? "true" : undefined}
                  aria-busy={pendingAction === "subscription" ? true : undefined}
                  onClick={() => void handleSubscriptionClick()}
                >
                  {pendingAction === "subscription" ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                      <span>{t.common?.processing}</span>
                    </>
                  ) : (
                    fillCopy(copy.upgradeTo, { tier: tierName })
                  )}
                </Button>
              </div>
            </div>
            <p className="md:col-span-2 text-xs text-center text-muted-foreground pt-1">
              {t.pricing.taxNotice} {t.pricing.merchantOfRecord}
            </p>
          </div>
        )}

        {/* Menu Pass only offer */}
        {showMenuPass && !showSubscription && (
          <div className="rounded-lg border border-gold/30 bg-gold/5 p-6 my-4 space-y-4">
            <div className="flex items-baseline justify-between">
              <div>
                <h3 className="font-serif text-xl text-charcoal">{copy.menuPassTitle}</h3>
                <p className="text-xs text-stone mt-1">{copy.menuPassBody}</p>
              </div>
              <span className="text-2xl font-serif font-bold text-charcoal">
                {menuPassFormattedPrice}
              </span>
            </div>

            <ul className="space-y-2 text-sm text-charcoal/80 pt-2">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-gold shrink-0" />
                <span>{copy.unlockAllRecipes}</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-gold shrink-0" />
                <span>{copy.vectorPdfClean}</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-gold shrink-0" />
                <span>{copy.lifetime}</span>
              </li>
            </ul>

            <div className="pt-2 space-y-2">
              <Button
                variant="hero"
                size="lg"
                className="w-full gap-2"
                disabled={isBusy}
                data-loading={pendingAction === "menu_pass" ? "true" : undefined}
                aria-busy={pendingAction === "menu_pass" ? true : undefined}
                onClick={() => void handleMenuPassClick()}
              >
                {pendingAction === "menu_pass" ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                    <span>{t.common?.processing}</span>
                  </>
                ) : (
                  <>
                    <span>{fillCopy(copy.buyMenuPass, { price: menuPassFormattedPrice })}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>
              <p className="text-xs text-center text-muted-foreground">
                {t.pricing.taxNotice} {t.pricing.merchantOfRecord}
              </p>
            </div>
          </div>
        )}

        {/* Subscription only offer (e.g. premium_equipment, complex_preferences, menu_generation_limit) */}
        {!showMenuPass && showSubscription && (
          <div className="space-y-4 py-4">
            {/* Value propositions */}
            <ul className="space-y-3">
              <li className="flex items-start gap-3">
                <div className="shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                  <Check className="w-3 h-3 text-gold" />
                </div>
                <span className="text-sm text-charcoal/80">
                  {fillCopy(copy.menusEveryWeek, { menus: targetConfig.limits.weeklyMenuLimit })}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <div className="shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                  <Check className="w-3 h-3 text-gold" />
                </div>
                <span className="text-sm text-charcoal/80">{copy.fullRecipesTechniques}</span>
              </li>
              <li className="flex items-start gap-3">
                <div className="shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                  <Check className="w-3 h-3 text-gold" />
                </div>
                <span className="text-sm text-charcoal/80">
                  {fillCopy(copy.pdfsPerWeekVector, { pdfs: targetConfig.limits.weeklyPdfLimit })}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <div className="shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                  <Check className="w-3 h-3 text-gold" />
                </div>
                <span className="text-sm text-charcoal/80">{copy.allProMethods}</span>
              </li>
            </ul>

            {/* Billing toggle */}
            <div className="bg-muted/30 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAnnual(false)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-full transition-colors",
                    !isAnnual
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-stone hover:text-charcoal"
                  )}
                >
                  {copy.monthly}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAnnual(true)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-full transition-colors flex items-center gap-1",
                    isAnnual
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-stone hover:text-charcoal"
                  )}
                >
                  {copy.annual}
                  <span className="text-xs opacity-80">
                    ({copy.save} {savingsPercent}%)
                  </span>
                </button>
              </div>

              <div className="text-center">
                <div className="flex items-baseline justify-center gap-1">
                  <span className="text-3xl font-bold text-charcoal">
                    {money(isAnnual ? annualPrice : monthlyPrice)}
                  </span>
                  <span className="text-stone">/{isAnnual ? copy.perYear : copy.perMonth}</span>
                </div>
                <p className="text-xs text-stone mt-1">{t.pricing.plusTaxShort}</p>
                {isAnnual && (
                  <p className="text-xs text-stone mt-1">
                    {fillCopy(copy.perMonthEquivalent, { price: money(monthlyEquivalent) })} •{" "}
                    {copy.cancelAnytime}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <Button
                variant="hero"
                size="lg"
                className="w-full gap-2"
                disabled={isBusy}
                data-loading={pendingAction === "subscription" ? "true" : undefined}
                aria-busy={pendingAction === "subscription" ? true : undefined}
                onClick={() => void handleSubscriptionClick()}
              >
                {pendingAction === "subscription" ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                    <span>{t.common?.processing}</span>
                  </>
                ) : (
                  cta
                )}
              </Button>
              <Button
                variant="ghost"
                size="lg"
                className="w-full text-stone hover:text-charcoal"
                disabled={isBusy}
                onClick={() => onOpenChange(false)}
              >
                {copy.maybeLater}
              </Button>
              <p className="text-xs text-center text-caption">
                {fillCopy(copy.guarantee, { days: REFUND_WINDOW_DAYS })}
              </p>
              <p className="text-xs text-center text-caption">{t.pricing.merchantOfRecord}</p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
