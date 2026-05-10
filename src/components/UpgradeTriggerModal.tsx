// Upgrade Trigger Modal
// Contextual upgrade prompts based on trigger type
// Supports both Free→Home Chef and Home Chef→Pro Host flows
// Shows "limit reached" dialog when top-tier users hit their limits

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Check, Sparkles, Crown, Zap, Shield, Clock } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  UpgradeTriggerContext,
  UpgradeTriggerMessage,
  UpgradeTriggerType,
} from "@/hooks/useUpgradeTriggers";
import { SubscriptionTier, getTierConfig } from "@/types/subscription";
import { cn } from "@/lib/utils";
import { useState } from "react";

interface UpgradeTriggerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: UpgradeTriggerContext | null;
  message: UpgradeTriggerMessage | null;
  currentTier: SubscriptionTier;
  onUpgrade: (tier: SubscriptionTier, isAnnual: boolean) => void;
  onSignUp?: () => void;
  isGuest?: boolean;
}

// Icons for different trigger types
const TRIGGER_ICONS: Partial<Record<UpgradeTriggerType, React.ReactNode>> = {
  menu_generation_limit: <Zap className="w-6 h-6" />,
  recipe_access_limit: <Sparkles className="w-6 h-6" />,
  pdf_export_limit: <Crown className="w-6 h-6" />,
  saved_menus_limit: <Shield className="w-6 h-6" />,
  complex_preferences: <Sparkles className="w-6 h-6" />,
  premium_equipment: <Zap className="w-6 h-6" />,
  power_user_detection: <Crown className="w-6 h-6" />,
  pdf_capacity_reached: <Crown className="w-6 h-6" />,
  saved_menus_capacity: <Shield className="w-6 h-6" />,
  professional_pattern: <Crown className="w-6 h-6" />,
  auth_required_recipe: <Sparkles className="w-6 h-6" />,
  auth_required_save: <Shield className="w-6 h-6" />,
  auth_required_pdf: <Crown className="w-6 h-6" />,
};

// Limit trigger types that should show "wait for reset" when at top tier
const WEEKLY_LIMIT_TRIGGERS: UpgradeTriggerType[] = [
  "menu_generation_limit",
  "pdf_export_limit",
  "pdf_capacity_reached",
];

const TOTAL_LIMIT_TRIGGERS: UpgradeTriggerType[] = ["saved_menus_limit", "saved_menus_capacity"];

export function UpgradeTriggerModal({
  open,
  onOpenChange,
  context,
  message,
  currentTier,
  onUpgrade,
  onSignUp,
  isGuest: _isGuest = false,
}: UpgradeTriggerModalProps) {
  const { t, language: _language } = useLanguage();
  const [isAnnual, setIsAnnual] = useState(true); // Default to annual billing

  if (!context || !message) return null;

  const targetTier = context.targetTier;
  const targetConfig = getTierConfig(targetTier);
  const isAuthTrigger = context.type.startsWith("auth_required_");

  // Detect if user is already at max tier and hitting a limit
  const isTopTierLimitReached =
    currentTier === "pro_host" &&
    (WEEKLY_LIMIT_TRIGGERS.includes(context.type) || TOTAL_LIMIT_TRIGGERS.includes(context.type));
  const isWeeklyLimit = WEEKLY_LIMIT_TRIGGERS.includes(context.type);

  // If top-tier user hitting a limit, show the "wait for reset" UI
  if (isTopTierLimitReached) {
    const weeklyTitle =
      t.upgradeTriggers?.proHostPdfLimit?.title ||
      "Oops! You've used all your credits for this week.";
    const weeklyDescription =
      t.upgradeTriggers?.proHostPdfLimit?.description ||
      "Don't worry, take it slow! Your credits will reset every Monday at 12am UTC. You've got this, just check back next week!";
    const totalTitle =
      t.upgradeTriggers?.proHostTotalLimit?.title || "You've reached your storage limit.";
    const totalDescription =
      t.upgradeTriggers?.proHostTotalLimit?.description ||
      "Your menu library is full! To save new menus, try removing some older ones you no longer need.";
    const ctaLabel = t.upgradeTriggers?.proHostPdfLimit?.cta || "Got it!";

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="text-center sm:text-left">
            <div className="mx-auto sm:mx-0 w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center text-foreground mb-4">
              <Clock className="w-6 h-6" />
            </div>
            <DialogTitle className="font-serif text-2xl text-charcoal">
              {isWeeklyLimit ? weeklyTitle : totalTitle}
            </DialogTitle>
            <DialogDescription className="text-stone">
              {isWeeklyLimit ? weeklyDescription : totalDescription}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            <Button variant="hero" size="lg" className="w-full" onClick={() => onOpenChange(false)}>
              {ctaLabel}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // Get translated content with fallbacks
  const getTranslatedText = (key: string, fallback: string) => {
    const keys = key.split(".");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let value: any = t;
    for (const k of keys) {
      value = value?.[k];
      if (!value) return fallback;
    }
    return value || fallback;
  };

  const title = getTranslatedText(message.titleKey, message.title);
  const description = getTranslatedText(message.descriptionKey, message.description);
  const ctaText = getTranslatedText(message.ctaKey, message.ctaText);

  // Calculate pricing display
  const monthlyPrice = targetConfig.monthlyPrice;
  const annualPrice = targetConfig.annualPrice;
  const monthlyEquivalent = Math.round((annualPrice / 12) * 100) / 100;
  const savingsPercent = targetConfig.annualSavingsPercent;

  const handleUpgrade = () => {
    if (isAuthTrigger && onSignUp) {
      onSignUp();
    } else {
      onUpgrade(targetTier, isAnnual);
    }
    onOpenChange(false);
  };

  const handleMaybeLater = () => {
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="text-center sm:text-left">
          <div className="mx-auto sm:mx-0 w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center text-foreground mb-4">
            {TRIGGER_ICONS[context.type] || <Sparkles className="w-6 h-6" />}
          </div>
          <DialogTitle className="font-serif text-2xl text-charcoal">{title}</DialogTitle>
          <DialogDescription className="text-stone">{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Value propositions */}
          <ul className="space-y-3">
            {message.valueProps.map((prop, i) => {
              const translatedProp = getTranslatedText(message.valuePropKeys[i], prop);
              return (
                <li key={i} className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                    <Check className="w-3 h-3 text-gold" />
                  </div>
                  <span className="text-sm text-charcoal/80">{translatedProp}</span>
                </li>
              );
            })}
          </ul>

          {/* Pricing toggle (only for paid upgrade triggers) */}
          {!isAuthTrigger && (
            <div className="bg-muted/30 rounded-lg p-4 space-y-3">
              {/* Billing toggle */}
              <div className="flex items-center justify-center gap-2">
                <button
                  onClick={() => setIsAnnual(false)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-full transition-colors",
                    !isAnnual
                      ? "bg-primary text-primary-foreground"
                      : "text-stone hover:text-charcoal"
                  )}
                >
                  {t.pricing?.monthly || "Monthly"}
                </button>
                <button
                  onClick={() => setIsAnnual(true)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-full transition-colors flex items-center gap-1",
                    isAnnual
                      ? "bg-primary text-primary-foreground"
                      : "text-stone hover:text-charcoal"
                  )}
                >
                  {t.pricing?.annual || "Annual"}
                  <span className="text-xs opacity-80">
                    ({t.pricing?.save || "SAVE"} {savingsPercent}%)
                  </span>
                </button>
              </div>

              {/* Price display */}
              <div className="text-center">
                <div className="flex items-baseline justify-center gap-1">
                  <span className="text-3xl font-bold text-charcoal">
                    ${isAnnual ? annualPrice : monthlyPrice.toFixed(2)}
                  </span>
                  <span className="text-stone">
                    /{isAnnual ? t.pricing?.year || "year" : t.pricing?.month || "month"}
                  </span>
                </div>
                {isAnnual && (
                  <p className="text-xs text-stone mt-1">
                    (${monthlyEquivalent.toFixed(2)}
                    {t.pricing?.perMonth || "/month"}) •{" "}
                    {t.pricing?.cancelAnytime || "Cancel anytime"}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Free badge for auth triggers */}
          {isAuthTrigger && (
            <div className="flex items-center justify-center gap-2 py-2">
              <span className="text-xs font-medium text-foreground bg-gold/10 px-3 py-1 rounded-full">
                {t.authGate?.freeForever || "Free forever"}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <Button variant="hero" size="lg" className="w-full" onClick={handleUpgrade}>
            {ctaText}
          </Button>

          <Button
            variant="ghost"
            size="lg"
            className="w-full text-stone hover:text-charcoal"
            onClick={handleMaybeLater}
          >
            {t.authGate?.maybeLater || "Maybe later"}
          </Button>

          {/* Refund note */}
          {message.refundNote && !isAuthTrigger && (
            <p className="text-xs text-center text-stone/70">
              {t.pricing?.moneyBackGuarantee || "30-day money-back guarantee"}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
