// Pricing Section Component
// Divided into two distinct sections:
// Section 1: "Get Your Permanent Menu Pass" (À la Carte vertical layout, unboxed)
// Section 2: "Choose Your Plan" (Free, Home Chef, Pro Host cards)
// Updated: 2026-10-28 - Per walkthrough design feedback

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
  const navigate = useNavigate();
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

  // Tiers to show depending on subscription toggle (Free, Home Chef, Pro Host)
  const visibleTiers = settings.subscriptionEnabled
    ? TIER_CONFIGS
    : TIER_CONFIGS.filter((tier) => tier.id === "free");

  return (
    <div className={cn("w-full", compact ? "py-4" : dense ? "py-4" : "py-10")}>
      {/* ─────────────────────────────────────────────────────────────
          SECTION 1: Get Your Permanent Menu Pass (À la Carte)
          Vertical layout directly on the page, unboxed
          ───────────────────────────────────────────────────────────── */}
      {settings.menuPassEnabled && !compact && (
        <section aria-labelledby="menu-pass-heading" className="max-w-xl mx-auto text-center mb-16">
          <h2 id="menu-pass-heading" className="text-2xl sm:text-3xl font-serif text-charcoal mb-4">
            {isZh ? "获取您的单份菜单永久通行证" : "Get Your Permanent Menu Pass"}
          </h2>

          <div className="flex flex-col items-center gap-3">
            <h3 className="text-xl font-serif text-gold font-medium">{menuPassDisplayName}</h3>

            <div className="inline-flex items-center gap-2">
              <span className="text-sm text-stone">
                {isZh
                  ? "按需解锁单份菜单，无需订阅"
                  : "Unlock any single menu without subscription"}
              </span>
              <span className="inline-flex items-center text-xs bg-gold/15 text-gold border border-gold/30 px-2.5 py-0.5 rounded-full font-medium">
                {isZh ? "终身可用" : "Lifetime"}
              </span>
            </div>

            {/* Price matching $79/year text-4xl font-serif text-charcoal styling */}
            <div className="flex items-baseline justify-center gap-1 my-2">
              <span className="text-4xl font-serif text-charcoal">{menuPassPriceFormatted}</span>
              <span className="text-stone text-sm">/{isZh ? "份菜单" : "menu"}</span>
            </div>

            {/* Benefit items in vertical list */}
            <ul className="text-left space-y-2.5 my-3 max-w-md mx-auto">
              <li className="flex items-start gap-2.5 text-sm text-charcoal/85">
                <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>
                  {isZh ? "解锁指定菜单所有菜品完整食谱" : "Full recipes & techniques for 1 menu"}
                </span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-charcoal/85">
                <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>
                  {isZh ? "高清矢量 A4 菜单卡与食谱集导出" : "High-res vector A4 PDF export"}
                </span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-charcoal/85">
                <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>{isZh ? "主厨私房烹饪与摆盘建议" : "Chef tips & plating techniques"}</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-charcoal/85">
                <Check className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>
                  {isZh ? "永久访问，无重复订阅扣费" : "Permanent access, no recurring fee"}
                </span>
              </li>
            </ul>

            <div className="pt-2 w-full max-w-xs mx-auto">
              <Button
                variant="hero"
                size="lg"
                className="w-full font-serif"
                onClick={() => {
                  if (isAuthenticated) {
                    navigate("/menu");
                  } else {
                    navigate("/", { state: { startInput: true } });
                  }
                }}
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
        </section>
      )}

      {/* Divider between Section 1 and Section 2 */}
      {settings.menuPassEnabled && !compact && (
        <hr className="border-t border-stone/15 max-w-3xl mx-auto mb-16" />
      )}

      {/* ─────────────────────────────────────────────────────────────
          SECTION 2: Choose Your Plan
          Subscription tiers (Free, Home Chef, Pro Host) in 3-card grid
          ───────────────────────────────────────────────────────────── */}
      <section aria-labelledby="plans-heading">
        <div className={cn("text-center", dense ? "mb-4" : "mb-8")}>
          <Heading
            id="plans-heading"
            className={cn(
              "font-serif text-charcoal mb-3",
              dense ? "text-2xl md:text-3xl" : "text-3xl md:text-4xl"
            )}
          >
            {t.pricing.chooseYourPlan}
          </Heading>
          {!dense && <p className="text-stone max-w-xl mx-auto">{t.pricing.subtitle}</p>}
        </div>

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

        {/* 3 Pricing Cards: Free, Home Chef, Pro Host */}
        <div
          className={cn(
            "grid gap-6 mx-auto",
            compact
              ? "grid-cols-1 max-w-md"
              : visibleTiers.length >= 3
                ? "grid-cols-1 md:grid-cols-3 max-w-5xl"
                : "grid-cols-1 max-w-md"
          )}
        >
          {visibleTiers.map((tier) => (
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
      </section>
    </div>
  );
}
