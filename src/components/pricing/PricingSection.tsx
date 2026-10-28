// Pricing Section Component
// Full pricing display with tier cards and billing toggle
// Updated: 2026-10-28 - Phase 6: Added À la Carte Menu Pass card, subscription toggle gating

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sparkles, Check } from "lucide-react";
import { PricingCard } from "./PricingCard";
import { TIER_CONFIGS, SubscriptionTier, Subscription } from "@/types/subscription";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { useMonetizationSettings } from "@/hooks/useMonetizationSettings";

interface PricingSectionProps {
  currentTier?: SubscriptionTier;
  currentSubscription?: Subscription | null;
  onSelectTier: (tierId: SubscriptionTier, isAnnual: boolean) => void;
  compact?: boolean;
  dense?: boolean;
  isAuthenticated?: boolean;
  isLoading?: boolean;
  /** Heading tag for the section title — pass "h1" on the dedicated /pricing page. */
  headingLevel?: "h1" | "h2";
}

function MenuPassPricingCard({
  displayName,
  priceFormatted,
  isAuthenticated,
}: {
  displayName: string;
  priceFormatted: string;
  isAuthenticated: boolean;
}) {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const isZh = language === "zh";

  return (
    <div className="relative rounded-2xl border border-gold/40 bg-card p-6 shadow-sm flex flex-col justify-between hover:border-gold/60 transition-colors">
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs uppercase tracking-wider font-semibold text-gold">
            {isZh ? "单菜单解锁" : "Single Menu"}
          </span>
          <span className="text-xs bg-gold/10 text-foreground px-2 py-0.5 rounded-full font-medium">
            {isZh ? "终身可用" : "Lifetime"}
          </span>
        </div>
        <h3 className="font-serif text-2xl text-charcoal">{displayName}</h3>
        <p className="text-sm text-stone mt-1">
          {isZh ? "按需解锁单份菜单，无需订阅" : "Unlock any single menu without subscription"}
        </p>

        <div className="mt-4 mb-6">
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-bold text-charcoal">{priceFormatted}</span>
            <span className="text-stone text-sm">/{isZh ? "份菜单" : "menu"}</span>
          </div>
          <p className="text-xs text-stone mt-1">
            {isZh ? "单次付费 • 永久生效" : "One-time purchase • Permanent"}
          </p>
        </div>

        <ul className="space-y-3 text-sm text-charcoal/80">
          <li className="flex items-start gap-2.5">
            <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
            <span>
              {isZh ? "解锁指定菜单所有菜品完整食谱" : "Full recipes & techniques for 1 menu"}
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
            <span>{isZh ? "高清矢量 A4 菜单卡与食谱集导出" : "High-res vector A4 PDF export"}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
            <span>{isZh ? "主厨私房烹饪与摆盘建议" : "Chef tips & plating techniques"}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
            <span>{isZh ? "永久访问，无重复订阅扣费" : "Permanent access, no recurring fee"}</span>
          </li>
        </ul>
      </div>

      <div className="pt-6 mt-4 border-t border-stone/10">
        <Button
          variant="hero"
          className="w-full"
          onClick={() => navigate(isAuthenticated ? "/user/menus" : "/")}
        >
          {isAuthenticated
            ? isZh
              ? "在已存菜单中解锁"
              : "Unlock on Saved Menus"
            : isZh
              ? "生成菜单并体验"
              : "Create a Menu First"}
        </Button>
      </div>
    </div>
  );
}

export function PricingSection({
  currentTier,
  currentSubscription,
  onSelectTier,
  compact = false,
  dense = false,
  isAuthenticated = false,
  isLoading = false,
  headingLevel: Heading = "h2",
}: PricingSectionProps) {
  const { t, language } = useLanguage();
  const settings = useMonetizationSettings();
  const isZh = language === "zh";

  // Default to annual billing
  const [isAnnual, setIsAnnual] = useState(true);

  // Trigger #18: Annual Billing Optimization - Show for monthly subscribers
  const showAnnualOptimization =
    settings.subscriptionEnabled &&
    currentSubscription?.billingCycle === "monthly" &&
    currentTier !== "free";

  const menuPassDisplayName = settings.menuPassDisplayName[isZh ? "zh" : "en"] || "À la Carte";
  const menuPassPriceFormatted = `$${(settings.menuPassPriceCents / 100).toFixed(2)}`;

  // Tiers to show depending on subscription toggle
  const visibleTiers = settings.subscriptionEnabled
    ? TIER_CONFIGS
    : TIER_CONFIGS.filter((tier) => tier.id === "free");

  const totalCards = visibleTiers.length + (settings.menuPassEnabled ? 1 : 0);

  const gridColsClass = compact
    ? "grid-cols-1 max-w-md"
    : totalCards >= 4
      ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-4 max-w-7xl"
      : totalCards === 3
        ? "grid-cols-1 md:grid-cols-3 max-w-5xl"
        : "grid-cols-1 md:grid-cols-2 max-w-3xl";

  return (
    <div className={cn("w-full", compact ? "py-4" : dense ? "py-4" : "py-12")}>
      {/* Header */}
      {!compact && (
        <div className={cn("text-center", dense ? "mb-4" : "mb-8")}>
          <Heading
            className={cn(
              "font-serif text-charcoal mb-3",
              dense ? "text-2xl md:text-3xl" : "text-3xl md:text-4xl"
            )}
          >
            {t.pricing.chooseYourPlan}
          </Heading>
          {!dense && <p className="text-stone max-w-xl mx-auto">{t.pricing.subtitle}</p>}
        </div>
      )}

      {/* Subscription paused banner */}
      {!settings.subscriptionEnabled && (
        <Alert className="max-w-2xl mx-auto border-gold/30 bg-card py-4 mb-6">
          <Sparkles className="h-4 w-4 text-gold" />
          <AlertDescription className="text-charcoal">
            {isZh
              ? "会员订阅暂停接受新注册。免费功能与单份菜单通行证（À la Carte）正常提供服务。"
              : "New subscriptions are temporarily closed. Free features and À la Carte menu unlocks remain fully active."}
          </AlertDescription>
        </Alert>
      )}

      {/* Annual Billing Optimization Banner - Trigger #18 */}
      {showAnnualOptimization && (
        <Alert
          className={cn("max-w-2xl mx-auto border-gold/30 bg-card py-4", dense ? "mb-4" : "mb-8")}
        >
          <Sparkles className="h-4 w-4 text-gold" />
          <AlertDescription className="text-charcoal">
            <span className="font-medium">
              {t.pricing?.switchToAnnual || "Switch to annual billing"}
            </span>{" "}
            {t.pricing?.andSave18 || "and save 18% on your"}{" "}
            {currentTier === "home_chef"
              ? t.pricing?.tiers?.homeChef || "Home Chef"
              : t.pricing?.tiers?.proHost || "Pro Host"}{" "}
            {t.pricing?.subscription || "subscription"}.
            {currentTier === "home_chef" &&
              ` ${t.pricing?.orUpgradeToProHost || "Or upgrade to Pro Host annual for unlimited everything."}`}
          </AlertDescription>
        </Alert>
      )}

      {/* Billing Toggle (only visible when subscriptions are enabled) */}
      {settings.subscriptionEnabled && (
        <div className={cn("flex items-center justify-center gap-3", dense ? "mb-4" : "mb-8")}>
          <Label
            htmlFor="billing-toggle"
            className={cn(
              "text-sm cursor-pointer transition-colors",
              !isAnnual ? "text-charcoal font-medium" : "text-stone"
            )}
          >
            {t.pricing.monthly}
          </Label>
          <Switch
            id="billing-toggle"
            checked={isAnnual}
            onCheckedChange={setIsAnnual}
            className="data-[state=checked]:bg-gold"
          />
          <Label
            htmlFor="billing-toggle"
            className={cn(
              "text-sm cursor-pointer transition-colors",
              isAnnual ? "text-charcoal font-medium" : "text-stone"
            )}
          >
            {t.pricing.annual}
            <span className="ml-1 text-xs text-gold">({t.pricing.saveUpTo} 20%)</span>
          </Label>
        </div>
      )}

      {/* Pricing Cards */}
      <div className={cn("grid gap-6 mx-auto", gridColsClass)}>
        {/* Free Plan Card */}
        {visibleTiers
          .filter((tier) => tier.id === "free")
          .map((tier) => (
            <PricingCard
              key={tier.id}
              tier={tier}
              isAnnual={isAnnual}
              isCurrentTier={currentTier === tier.id}
              currentUserTier={currentTier}
              isAuthenticated={isAuthenticated}
              isLoading={isLoading}
              onSelect={(tierId) => onSelectTier(tierId as SubscriptionTier, isAnnual)}
            />
          ))}

        {/* À la Carte Menu Pass Card */}
        {settings.menuPassEnabled && (
          <MenuPassPricingCard
            displayName={menuPassDisplayName}
            priceFormatted={menuPassPriceFormatted}
            isAuthenticated={isAuthenticated}
          />
        )}

        {/* Paid Subscription Tiers */}
        {visibleTiers
          .filter((tier) => tier.id !== "free")
          .map((tier) => (
            <PricingCard
              key={tier.id}
              tier={tier}
              isAnnual={isAnnual}
              isCurrentTier={currentTier === tier.id}
              currentUserTier={currentTier}
              isAuthenticated={isAuthenticated}
              isLoading={isLoading}
              onSelect={(tierId) => onSelectTier(tierId as SubscriptionTier, isAnnual)}
            />
          ))}
      </div>

      {/* Upgrade/Downgrade Note */}
      {!compact && settings.subscriptionEnabled && (
        <p className="text-center text-sm text-muted-foreground mt-6 max-w-2xl mx-auto">
          {t.pricing.upgradeDowngradeNote ||
            "Upgrade anytime for instant access. Downgrades take effect at your next billing date, keep your current benefits until then."}
        </p>
      )}

      {/* Trust badges */}
      {!compact && (
        <div className="flex flex-wrap items-center justify-center gap-6 mt-8 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="text-gold">{"\u2713"}</span>
            {t.pricing.moneyBackGuarantee}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-gold">{"\u2713"}</span>
            {t.pricing.cancelAnytime}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-gold">{"\u2713"}</span>
            {t.pricing.securePayment}
          </span>
        </div>
      )}
    </div>
  );
}
