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
 * - Dual-offer triggers (recipe_access, pdf_export, pdf_limit) offer Menu Pass ($2.99)
 *   and Subscription upgrade when both are enabled.
 */

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Check, Sparkles, Crown, Zap, Lock, Clock, FileText, ArrowRight } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { useMonetizationSettings } from "@/hooks/useMonetizationSettings";
import { SubscriptionTier, getTierConfig } from "@/types/subscription";
import { cn } from "@/lib/utils";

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
  onUpgradeSubscription?: (tier: SubscriptionTier, isAnnual: boolean) => void;
  onPurchaseMenuPass?: (menuId?: string) => void;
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
  const { language } = useLanguage();
  const lang = language === "zh" ? "zh" : "en";
  const settings = useMonetizationSettings();

  const [isAnnual, setIsAnnual] = useState(true);

  const triggerId = normalizeTriggerId(rawTriggerId);

  // Settings with preview overrides
  const menuPassEnabled = previewOverrides?.menuPassEnabled ?? settings.menuPassEnabled;
  const subscriptionEnabled = previewOverrides?.subscriptionEnabled ?? settings.subscriptionEnabled;
  const menuPassPriceCents = previewOverrides?.menuPassPriceCents ?? settings.menuPassPriceCents;
  const menuPassFormattedPrice = `$${(menuPassPriceCents / 100).toFixed(2)}`;

  const allowedOffers = settings.getTriggerOffers(triggerId);

  // Target tier determination
  const targetTier: SubscriptionTier =
    propTargetTier || (currentTier === "home_chef" ? "pro_host" : "home_chef");
  const targetConfig = getTierConfig(targetTier);

  // Permutation flags
  const showMenuPass = menuPassEnabled && allowedOffers.includes("menu_pass");
  const showSubscription =
    subscriptionEnabled && allowedOffers.includes("subscription") && currentTier !== "pro_host";

  // Copy strings with placeholder formatting
  const rawCopy = settings.getTriggerCopy(triggerId, lang);
  const title =
    previewOverrides?.title ||
    rawCopy.title
      .replace("{price}", menuPassFormattedPrice)
      .replace("{tier}", targetConfig.name)
      .replace("{limit}", String(targetConfig.limits.weeklyMenuLimit));

  const description =
    previewOverrides?.description ||
    rawCopy.description
      .replace("{price}", menuPassFormattedPrice)
      .replace("{tier}", targetConfig.name)
      .replace("{limit}", String(targetConfig.limits.weeklyMenuLimit));

  const cta = previewOverrides?.cta || rawCopy.cta;

  // Handle actions
  const handleMenuPassClick = () => {
    if (onPurchaseMenuPass) {
      onPurchaseMenuPass(menuId);
    }
  };

  const handleSubscriptionClick = () => {
    if (onUpgradeSubscription) {
      onUpgradeSubscription(targetTier, isAnnual);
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
              {lang === "zh" ? "功能暂未开放" : "Feature Unavailable"}
            </DialogTitle>
            <DialogDescription className="text-stone">
              {lang === "zh"
                ? "此高级烹饪选项需要会员订阅支持。目前订阅功能暂停开放新注册，敬请期待。"
                : "This premium option requires a subscription. New subscription signups are temporarily closed."}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-4">
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              onClick={() => onOpenChange(false)}
            >
              {lang === "zh" ? "知道了" : "Understood"}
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
              {lang === "zh" ? "本周额度已用尽" : "Weekly Limit Reached"}
            </DialogTitle>
            <DialogDescription className="text-stone">
              {lang === "zh"
                ? "您已用完本周的免费菜单生成额度。额度将于每周一 UTC 00:00 自动刷新，欢迎届时使用！"
                : "You've reached your free weekly menu generation limit. Your quota resets every Monday at 12am UTC."}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-4">
            <Button variant="hero" size="lg" className="w-full" onClick={() => onOpenChange(false)}>
              {lang === "zh" ? "好的" : "Got it!"}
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
              {lang === "zh" ? "本周导出额度已用尽" : "Weekly PDF Limit Reached"}
            </DialogTitle>
            <DialogDescription className="text-stone">
              {lang === "zh"
                ? "您已用完 Pro Host 本周的 20 份 PDF 导出额度。额度将在下周一 UTC 00:00 自动重置。"
                : "You've reached your 20 PDF exports for this week. Your quota resets every Monday at 12am UTC."}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-4">
            <Button variant="hero" size="lg" className="w-full" onClick={() => onOpenChange(false)}>
              {lang === "zh" ? "知道了" : "Got it!"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // Calculate subscription pricing
  const monthlyPrice = targetConfig.monthlyPrice;
  const annualPrice = targetConfig.annualPrice;
  const monthlyEquivalent = Math.round((annualPrice / 12) * 100) / 100;
  const savingsPercent = targetConfig.annualSavingsPercent;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "max-h-[90vh] overflow-y-auto",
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
                    {lang === "zh" ? "单次解锁" : "One-Time Unlock"}
                  </span>
                  <span className="text-lg font-serif font-bold text-charcoal">
                    {menuPassFormattedPrice}
                  </span>
                </div>
                <h3 className="font-serif text-lg text-charcoal">
                  {lang === "zh" ? "永久解锁此菜单" : "Purchase This Menu Permanently"}
                </h3>
                <p className="text-xs text-stone">
                  {lang === "zh"
                    ? "永久享有本份菜单的完整食谱查看与高清 PDF 导出权限，无需开通订阅。"
                    : "Covers full recipe access and high-resolution vector PDF export for this menu permanently."}
                </p>
                <ul className="space-y-2 text-xs text-charcoal/80 pt-2">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>
                      {lang === "zh" ? "查看所有菜品完整食谱" : "Full recipes for all dishes"}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>
                      {lang === "zh"
                        ? "高清 A4 菜单卡与食谱集导出"
                        : "High-res vector A4 PDF export"}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>
                      {lang === "zh"
                        ? "永久生效，无后续扣费"
                        : "Permanent access, no recurring charge"}
                    </span>
                  </li>
                </ul>
              </div>

              <div className="pt-5">
                <Button variant="hero" className="w-full gap-1.5" onClick={handleMenuPassClick}>
                  <span>
                    {lang === "zh"
                      ? `购买通行证 (${menuPassFormattedPrice})`
                      : `Buy Menu Pass (${menuPassFormattedPrice})`}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Offer 2: Subscription Upgrade */}
            <div className="rounded-lg border border-stone/20 bg-card p-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider font-semibold text-charcoal">
                    {lang === "zh" ? "全站畅享" : "All-Inclusive"}
                  </span>
                  <span className="text-lg font-serif font-bold text-charcoal">
                    ${isAnnual ? annualPrice : monthlyPrice.toFixed(2)}
                    <span className="text-xs font-normal text-stone">
                      /{isAnnual ? (lang === "zh" ? "年" : "yr") : lang === "zh" ? "月" : "mo"}
                    </span>
                  </span>
                </div>
                <h3 className="font-serif text-lg text-charcoal">
                  {lang === "zh"
                    ? `升级至 ${targetConfig.name}`
                    : `Upgrade to ${targetConfig.name}`}
                </h3>
                <p className="text-xs text-stone">
                  {lang === "zh"
                    ? "解锁所有生成菜单的完整食谱、每周 PDF 导出额度以及专业烹饪选项。"
                    : "Unlimited full recipes, weekly PDF export allowance, and pro cooking techniques."}
                </p>
                <ul className="space-y-2 text-xs text-charcoal/80 pt-2">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>
                      {lang === "zh"
                        ? `每周 ${targetConfig.limits.weeklyMenuLimit} 份菜单生成`
                        : `${targetConfig.limits.weeklyMenuLimit} menu generations/week`}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>
                      {lang === "zh"
                        ? `每周 ${targetConfig.limits.weeklyPdfLimit} 份高清 PDF 导出`
                        : `${targetConfig.limits.weeklyPdfLimit} clean PDF exports/week`}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span>
                      {lang === "zh"
                        ? "高级烹饪方式与偏好定制"
                        : "Pro cooking methods & preferences"}
                    </span>
                  </li>
                </ul>
              </div>

              <div className="pt-5 space-y-2">
                <div className="flex items-center justify-center gap-2 pb-1">
                  <button
                    type="button"
                    onClick={() => setIsAnnual(false)}
                    className={cn(
                      "px-2.5 py-1 text-xs rounded-full transition-colors",
                      !isAnnual
                        ? "bg-primary text-primary-foreground font-medium"
                        : "text-stone hover:text-charcoal"
                    )}
                  >
                    {lang === "zh" ? "按月" : "Monthly"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAnnual(true)}
                    className={cn(
                      "px-2.5 py-1 text-xs rounded-full transition-colors",
                      isAnnual
                        ? "bg-primary text-primary-foreground font-medium"
                        : "text-stone hover:text-charcoal"
                    )}
                  >
                    {lang === "zh"
                      ? `按年 (省 ${savingsPercent}%)`
                      : `Annual (Save ${savingsPercent}%)`}
                  </button>
                </div>
                <Button variant="outline" className="w-full" onClick={handleSubscriptionClick}>
                  {lang === "zh"
                    ? `升级至 ${targetConfig.name}`
                    : `Upgrade to ${targetConfig.name}`}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Menu Pass only offer */}
        {showMenuPass && !showSubscription && (
          <div className="rounded-lg border border-gold/30 bg-gold/5 p-6 my-4 space-y-4">
            <div className="flex items-baseline justify-between">
              <div>
                <h3 className="font-serif text-xl text-charcoal">
                  {lang === "zh" ? "单份菜单通行证" : "Menu Pass"}
                </h3>
                <p className="text-xs text-stone mt-1">
                  {lang === "zh"
                    ? "永久享有本份菜单的完整食谱与高清 PDF 导出权限。"
                    : "Permanent access to full recipes and vector PDF export for this menu."}
                </p>
              </div>
              <span className="text-2xl font-serif font-bold text-charcoal">
                {menuPassFormattedPrice}
              </span>
            </div>

            <ul className="space-y-2 text-sm text-charcoal/80 pt-2">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-gold shrink-0" />
                <span>
                  {lang === "zh" ? "解锁本菜单全部菜品完整食谱" : "Unlock all dish recipes"}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-gold shrink-0" />
                <span>
                  {lang === "zh"
                    ? "高清 A4 矢量 PDF 导出 (无水印)"
                    : "High-resolution vector PDF export"}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-gold shrink-0" />
                <span>
                  {lang === "zh" ? "一次购买，终身可用" : "One-time purchase, lifetime access"}
                </span>
              </li>
            </ul>

            <div className="pt-2">
              <Button
                variant="hero"
                size="lg"
                className="w-full gap-2"
                onClick={handleMenuPassClick}
              >
                <span>
                  {lang === "zh"
                    ? `购买通行证 (${menuPassFormattedPrice})`
                    : `Buy Menu Pass (${menuPassFormattedPrice})`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </Button>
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
                  {lang === "zh"
                    ? `每周 ${targetConfig.limits.weeklyMenuLimit} 份菜单生成`
                    : `${targetConfig.limits.weeklyMenuLimit} menu generations every week`}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <div className="shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                  <Check className="w-3 h-3 text-gold" />
                </div>
                <span className="text-sm text-charcoal/80">
                  {lang === "zh"
                    ? "完整食谱与主厨专业烹饪技巧"
                    : "Full recipes with chef techniques and tips"}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <div className="shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                  <Check className="w-3 h-3 text-gold" />
                </div>
                <span className="text-sm text-charcoal/80">
                  {lang === "zh"
                    ? `每周 ${targetConfig.limits.weeklyPdfLimit} 份高清矢量 PDF 导出`
                    : `${targetConfig.limits.weeklyPdfLimit} clean PDF exports per week`}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <div className="shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                  <Check className="w-3 h-3 text-gold" />
                </div>
                <span className="text-sm text-charcoal/80">
                  {lang === "zh"
                    ? "高级烹饪方式与偏好自由定制"
                    : "Access to all pro cooking methods and advanced dietary preferences"}
                </span>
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
                  {lang === "zh" ? "按月" : "Monthly"}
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
                  {lang === "zh" ? "按年" : "Annual"}
                  <span className="text-xs opacity-80">
                    ({lang === "zh" ? "省" : "SAVE"} {savingsPercent}%)
                  </span>
                </button>
              </div>

              <div className="text-center">
                <div className="flex items-baseline justify-center gap-1">
                  <span className="text-3xl font-bold text-charcoal">
                    ${isAnnual ? annualPrice : monthlyPrice.toFixed(2)}
                  </span>
                  <span className="text-stone">
                    /{isAnnual ? (lang === "zh" ? "年" : "year") : lang === "zh" ? "月" : "month"}
                  </span>
                </div>
                {isAnnual && (
                  <p className="text-xs text-stone mt-1">
                    (${monthlyEquivalent.toFixed(2)}/mo) •{" "}
                    {lang === "zh" ? "随时可取消" : "Cancel anytime"}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <Button variant="hero" size="lg" className="w-full" onClick={handleSubscriptionClick}>
                {cta}
              </Button>
              <Button
                variant="ghost"
                size="lg"
                className="w-full text-stone hover:text-charcoal"
                onClick={() => onOpenChange(false)}
              >
                {lang === "zh" ? "稍后再说" : "Maybe later"}
              </Button>
              <p className="text-xs text-center text-stone/70">
                {lang === "zh" ? "30 天全额退款保障" : "30-day money-back guarantee"}
              </p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
