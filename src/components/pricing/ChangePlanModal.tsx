// Change Plan Modal Component
// Redesigned with calm, quiet UI following user guidelines
// Structure: Header → Current Plan Card → Target Plan Dropdown → Target Plan Container (Card with Value Props + Tips) → CTAs

import { useState, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Subscription, SubscriptionTier, BillingCycle } from "@/types/subscription";
import { Loader2 } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

interface PlanOption {
  id: string;
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  displayName: string;
  price: string;
  priceLabel: string;
  direction: "upgrade" | "downgrade" | "switch";
  directionLabel: string;
  valueProps: string[];
  tips: string;
  isIntervalDowngrade?: boolean;
}

interface ChangePlanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription | null;
  onConfirmChange: (
    tier: SubscriptionTier,
    billingCycle: BillingCycle,
    isIntervalDowngrade?: boolean
  ) => Promise<void>;
  periodEndDate?: string;
}

export function ChangePlanModal({
  open,
  onOpenChange,
  subscription,
  onConfirmChange,
  periodEndDate,
}: ChangePlanModalProps) {
  const { t } = useLanguage();
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);

  const currentTier = subscription?.tier || "free";
  const currentBillingCycle = subscription?.billingCycle || "annual";

  // Format dates for display
  // If no periodEndDate is provided (free tier or loading), use empty string
  // The tips that use {date} will handle this gracefully
  const formattedEndDate = periodEndDate
    ? new Date(periodEndDate).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";

  // Get tier display name
  const getTierName = (tier: SubscriptionTier): string => {
    if (tier === "free") return t.pricing?.tiers?.free || "Free";
    if (tier === "home_chef") return t.pricing?.tiers?.homeChef || "Home Chef";
    if (tier === "pro_host") return t.pricing?.tiers?.proHost || "Pro Host";
    return tier;
  };

  // Get current plan price display (price and label separate for consistent styling)
  const getCurrentPlanPriceInfo = (): { price: string; label: string } => {
    const yearLabel = `/${t.pricing?.year || "year"}`;
    const monthLabel = `/${t.pricing?.month || "month"}`;

    if (currentTier === "free") return { price: "$0", label: "" };
    if (currentTier === "home_chef") {
      return currentBillingCycle === "annual"
        ? { price: "$79", label: yearLabel }
        : { price: "$7.99", label: monthLabel };
    }
    if (currentTier === "pro_host") {
      return currentBillingCycle === "annual"
        ? { price: "$169", label: yearLabel }
        : { price: "$16.99", label: monthLabel };
    }
    return { price: "", label: "" };
  };

  const currentPriceInfo = getCurrentPlanPriceInfo();

  // Get translations for value props and tips
  const getChangePlanText = (key: string): string => {
    return (t.changePlan as any)?.[key] || key;
  };

  // Generate plan options based on current state
  const planOptions = useMemo((): PlanOption[] => {
    const options: PlanOption[] = [];
    const yearLabel = t.pricing?.year || "year";
    const monthLabel = t.pricing?.month || "month";

    if (currentTier === "free") {
      // Free → Home Chef Annual
      options.push({
        id: "home_chef_annual",
        tier: "home_chef",
        billingCycle: "annual",
        displayName: `${getTierName("home_chef")} · $79/${yearLabel}`,
        price: "$79",
        priceLabel: `/${yearLabel}`,
        direction: "upgrade",
        directionLabel: getChangePlanText("directionUpgrade"),
        valueProps: [
          getChangePlanText("valuePropHomeChefMenus"),
          getChangePlanText("valuePropHomeChefSaved"),
          getChangePlanText("valuePropHomeChefPdfs"),
        ],
        tips: getChangePlanText("tipsFreeToHomeChefAnnual"),
      });
      // Free → Home Chef Monthly
      options.push({
        id: "home_chef_monthly",
        tier: "home_chef",
        billingCycle: "monthly",
        displayName: `${getTierName("home_chef")} · $7.99/${monthLabel}`,
        price: "$7.99",
        priceLabel: `/${monthLabel}`,
        direction: "upgrade",
        directionLabel: getChangePlanText("directionUpgrade"),
        valueProps: [
          getChangePlanText("valuePropHomeChefMenus"),
          getChangePlanText("valuePropHomeChefSaved"),
          getChangePlanText("valuePropHomeChefPdfs"),
        ],
        tips: getChangePlanText("tipsFreeToHomeChefMonthly"),
      });
      // Free → Pro Host Annual
      options.push({
        id: "pro_host_annual",
        tier: "pro_host",
        billingCycle: "annual",
        displayName: `${getTierName("pro_host")} · $169/${yearLabel}`,
        price: "$169",
        priceLabel: `/${yearLabel}`,
        direction: "upgrade",
        directionLabel: getChangePlanText("directionUpgrade"),
        valueProps: [
          getChangePlanText("valuePropProHostMenus"),
          getChangePlanText("valuePropProHostSaved"),
          getChangePlanText("valuePropProHostPdfs"),
        ],
        tips: getChangePlanText("tipsFreeToProHostAnnual"),
      });
      // Free → Pro Host Monthly
      options.push({
        id: "pro_host_monthly",
        tier: "pro_host",
        billingCycle: "monthly",
        displayName: `${getTierName("pro_host")} · $16.99/${monthLabel}`,
        price: "$16.99",
        priceLabel: `/${monthLabel}`,
        direction: "upgrade",
        directionLabel: getChangePlanText("directionUpgrade"),
        valueProps: [
          getChangePlanText("valuePropProHostMenus"),
          getChangePlanText("valuePropProHostSaved"),
          getChangePlanText("valuePropProHostPdfs"),
        ],
        tips: getChangePlanText("tipsFreeToProHostMonthly"),
      });
    } else if (currentTier === "home_chef") {
      if (currentBillingCycle === "annual") {
        // Home Chef Annual → Pro Host Annual
        options.push({
          id: "pro_host_annual",
          tier: "pro_host",
          billingCycle: "annual",
          displayName: `${getTierName("pro_host")} · $169/${yearLabel}`,
          price: "$169",
          priceLabel: `/${yearLabel}`,
          direction: "upgrade",
          directionLabel: getChangePlanText("directionUpgrade"),
          valueProps: [
            getChangePlanText("valuePropProHostMenus"),
            getChangePlanText("valuePropProHostSaved"),
            getChangePlanText("valuePropProHostPdfs"),
          ],
          tips: getChangePlanText("tipsHomeChefAnnualToProAnnual").replace(
            "{date}",
            formattedEndDate
          ),
        });
        // Home Chef Annual → Pro Host Monthly
        options.push({
          id: "pro_host_monthly",
          tier: "pro_host",
          billingCycle: "monthly",
          displayName: `${getTierName("pro_host")} · $16.99/${monthLabel}`,
          price: "$16.99",
          priceLabel: `/${monthLabel}`,
          direction: "upgrade",
          directionLabel: getChangePlanText("directionUpgrade"),
          valueProps: [
            getChangePlanText("valuePropProHostMenus"),
            getChangePlanText("valuePropProHostSaved"),
            getChangePlanText("valuePropProHostPdfs"),
          ],
          tips: getChangePlanText("tipsHomeChefAnnualToProMonthly"),
        });
        // Home Chef Annual → Home Chef Monthly (switch)
        options.push({
          id: "home_chef_monthly",
          tier: "home_chef",
          billingCycle: "monthly",
          displayName: `${getTierName("home_chef")} · $7.99/${monthLabel}`,
          price: "$7.99",
          priceLabel: `/${monthLabel}`,
          direction: "switch",
          directionLabel: getChangePlanText("directionSwitch"),
          isIntervalDowngrade: true,
          valueProps: [
            getChangePlanText("valuePropHomeChefMenus"),
            getChangePlanText("valuePropHomeChefSaved"),
            getChangePlanText("valuePropHomeChefPdfs"),
          ],
          tips: getChangePlanText("tipsHomeChefAnnualToMonthly"),
        });
        // Home Chef Annual → Free
        options.push({
          id: "free",
          tier: "free",
          billingCycle: "annual",
          displayName: getTierName("free"),
          price: "$0",
          priceLabel: "",
          direction: "downgrade",
          directionLabel: getChangePlanText("directionDowngrade"),
          valueProps: [
            getChangePlanText("valuePropFreeMenus"),
            getChangePlanText("valuePropFreeSaved"),
            getChangePlanText("valuePropFreePdfs"),
          ],
          tips: getChangePlanText("tipsHomeChefToFree").replace("{date}", formattedEndDate),
        });
      } else {
        // Home Chef Monthly → Pro Host Annual
        options.push({
          id: "pro_host_annual",
          tier: "pro_host",
          billingCycle: "annual",
          displayName: `${getTierName("pro_host")} · $169/${yearLabel}`,
          price: "$169",
          priceLabel: `/${yearLabel}`,
          direction: "upgrade",
          directionLabel: getChangePlanText("directionUpgrade"),
          valueProps: [
            getChangePlanText("valuePropProHostMenus"),
            getChangePlanText("valuePropProHostSaved"),
            getChangePlanText("valuePropProHostPdfs"),
          ],
          tips: getChangePlanText("tipsHomeChefMonthlyToProAnnual"),
        });
        // Home Chef Monthly → Pro Host Monthly
        options.push({
          id: "pro_host_monthly",
          tier: "pro_host",
          billingCycle: "monthly",
          displayName: `${getTierName("pro_host")} · $16.99/${monthLabel}`,
          price: "$16.99",
          priceLabel: `/${monthLabel}`,
          direction: "upgrade",
          directionLabel: getChangePlanText("directionUpgrade"),
          valueProps: [
            getChangePlanText("valuePropProHostMenus"),
            getChangePlanText("valuePropProHostSaved"),
            getChangePlanText("valuePropProHostPdfs"),
          ],
          tips: getChangePlanText("tipsHomeChefMonthlyToProMonthly"),
        });
        // Home Chef Monthly → Home Chef Annual (switch/upgrade)
        options.push({
          id: "home_chef_annual",
          tier: "home_chef",
          billingCycle: "annual",
          displayName: `${getTierName("home_chef")} · $79/${yearLabel}`,
          price: "$79",
          priceLabel: `/${yearLabel}`,
          direction: "switch",
          directionLabel: getChangePlanText("directionSwitch"),
          valueProps: [
            getChangePlanText("valuePropHomeChefMenus"),
            getChangePlanText("valuePropHomeChefSaved"),
            getChangePlanText("valuePropHomeChefPdfs"),
          ],
          tips: getChangePlanText("tipsHomeChefMonthlyToAnnual"),
        });
        // Home Chef Monthly → Free
        options.push({
          id: "free",
          tier: "free",
          billingCycle: "monthly",
          displayName: getTierName("free"),
          price: "$0",
          priceLabel: "",
          direction: "downgrade",
          directionLabel: getChangePlanText("directionDowngrade"),
          valueProps: [
            getChangePlanText("valuePropFreeMenus"),
            getChangePlanText("valuePropFreeSaved"),
            getChangePlanText("valuePropFreePdfs"),
          ],
          tips: getChangePlanText("tipsHomeChefToFree").replace("{date}", formattedEndDate),
        });
      }
    } else if (currentTier === "pro_host") {
      if (currentBillingCycle === "annual") {
        // Pro Host Annual → Pro Host Monthly (switch)
        options.push({
          id: "pro_host_monthly",
          tier: "pro_host",
          billingCycle: "monthly",
          displayName: `${getTierName("pro_host")} · $16.99/${monthLabel}`,
          price: "$16.99",
          priceLabel: `/${monthLabel}`,
          direction: "switch",
          directionLabel: getChangePlanText("directionSwitch"),
          isIntervalDowngrade: true,
          valueProps: [
            getChangePlanText("valuePropProHostMenus"),
            getChangePlanText("valuePropProHostSaved"),
            getChangePlanText("valuePropProHostPdfs"),
          ],
          tips: getChangePlanText("tipsProHostAnnualToMonthly"),
        });
        // Pro Host Annual → Home Chef Annual
        options.push({
          id: "home_chef_annual",
          tier: "home_chef",
          billingCycle: "annual",
          displayName: `${getTierName("home_chef")} · $79/${yearLabel}`,
          price: "$79",
          priceLabel: `/${yearLabel}`,
          direction: "downgrade",
          directionLabel: getChangePlanText("directionDowngrade"),
          valueProps: [
            getChangePlanText("valuePropHomeChefMenus"),
            getChangePlanText("valuePropHomeChefSaved"),
            getChangePlanText("valuePropHomeChefPdfs"),
          ],
          tips: getChangePlanText("tipsProHostToHomeChef").replace("{date}", formattedEndDate),
        });
        // Pro Host Annual → Home Chef Monthly
        options.push({
          id: "home_chef_monthly",
          tier: "home_chef",
          billingCycle: "monthly",
          displayName: `${getTierName("home_chef")} · $7.99/${monthLabel}`,
          price: "$7.99",
          priceLabel: `/${monthLabel}`,
          direction: "downgrade",
          directionLabel: getChangePlanText("directionDowngrade"),
          valueProps: [
            getChangePlanText("valuePropHomeChefMenus"),
            getChangePlanText("valuePropHomeChefSaved"),
            getChangePlanText("valuePropHomeChefPdfs"),
          ],
          tips: getChangePlanText("tipsProHostToHomeChefMonthly").replace(
            "{date}",
            formattedEndDate
          ),
        });
        // Pro Host Annual → Free
        options.push({
          id: "free",
          tier: "free",
          billingCycle: "annual",
          displayName: getTierName("free"),
          price: "$0",
          priceLabel: "",
          direction: "downgrade",
          directionLabel: getChangePlanText("directionDowngrade"),
          valueProps: [
            getChangePlanText("valuePropFreeMenus"),
            getChangePlanText("valuePropFreeSaved"),
            getChangePlanText("valuePropFreePdfs"),
          ],
          tips: getChangePlanText("tipsProHostToFree").replace("{date}", formattedEndDate),
        });
      } else {
        // Pro Host Monthly → Pro Host Annual (switch/upgrade)
        options.push({
          id: "pro_host_annual",
          tier: "pro_host",
          billingCycle: "annual",
          displayName: `${getTierName("pro_host")} · $169/${yearLabel}`,
          price: "$169",
          priceLabel: `/${yearLabel}`,
          direction: "switch",
          directionLabel: getChangePlanText("directionSwitch"),
          valueProps: [
            getChangePlanText("valuePropProHostMenus"),
            getChangePlanText("valuePropProHostSaved"),
            getChangePlanText("valuePropProHostPdfs"),
          ],
          tips: getChangePlanText("tipsProHostMonthlyToAnnual"),
        });
        // Pro Host Monthly → Home Chef Annual
        options.push({
          id: "home_chef_annual",
          tier: "home_chef",
          billingCycle: "annual",
          displayName: `${getTierName("home_chef")} · $79/${yearLabel}`,
          price: "$79",
          priceLabel: `/${yearLabel}`,
          direction: "downgrade",
          directionLabel: getChangePlanText("directionDowngrade"),
          valueProps: [
            getChangePlanText("valuePropHomeChefMenus"),
            getChangePlanText("valuePropHomeChefSaved"),
            getChangePlanText("valuePropHomeChefPdfs"),
          ],
          tips: getChangePlanText("tipsProHostToHomeChef").replace("{date}", formattedEndDate),
        });
        // Pro Host Monthly → Home Chef Monthly
        options.push({
          id: "home_chef_monthly",
          tier: "home_chef",
          billingCycle: "monthly",
          displayName: `${getTierName("home_chef")} · $7.99/${monthLabel}`,
          price: "$7.99",
          priceLabel: `/${monthLabel}`,
          direction: "downgrade",
          directionLabel: getChangePlanText("directionDowngrade"),
          valueProps: [
            getChangePlanText("valuePropHomeChefMenus"),
            getChangePlanText("valuePropHomeChefSaved"),
            getChangePlanText("valuePropHomeChefPdfs"),
          ],
          tips: getChangePlanText("tipsProHostToHomeChefMonthly").replace(
            "{date}",
            formattedEndDate
          ),
        });
        // Pro Host Monthly → Free
        options.push({
          id: "free",
          tier: "free",
          billingCycle: "monthly",
          displayName: getTierName("free"),
          price: "$0",
          priceLabel: "",
          direction: "downgrade",
          directionLabel: getChangePlanText("directionDowngrade"),
          valueProps: [
            getChangePlanText("valuePropFreeMenus"),
            getChangePlanText("valuePropFreeSaved"),
            getChangePlanText("valuePropFreePdfs"),
          ],
          tips: getChangePlanText("tipsProHostToFree").replace("{date}", formattedEndDate),
        });
      }
    }

    return options;
  }, [currentTier, currentBillingCycle, formattedEndDate, t]);

  const selectedOption = planOptions.find((o) => o.id === selectedPlanId) || planOptions[0];

  const handleConfirm = async () => {
    if (!selectedOption) return;

    setIsProcessing(true);
    try {
      await onConfirmChange(
        selectedOption.tier,
        selectedOption.billingCycle,
        selectedOption.isIntervalDowngrade
      );
      onOpenChange(false);
    } finally {
      setIsProcessing(false);
    }
  };

  // Get direction chip styles - using semantic tokens
  const getDirectionChipStyles = (direction: "upgrade" | "downgrade" | "switch") => {
    switch (direction) {
      case "upgrade":
        return "bg-primary/10 text-primary border-primary/20";
      case "downgrade":
        return "bg-muted text-stone border-border/50";
      case "switch":
        return "bg-muted/50 text-charcoal/70 border-border/40";
      default:
        return "bg-muted text-stone border-border/50";
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-md sm:max-w-lg p-4 sm:p-6">
        {/* Header */}
        <DialogHeader className="shrink-0 pb-2">
          <DialogTitle className="font-serif text-xl text-charcoal">
            {t.changePlan?.title || "Change Plan"}
          </DialogTitle>
          <DialogDescription className="text-stone text-sm">
            {t.changePlan?.subtitle ||
              "Select a new plan to upgrade or downgrade your subscription."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Current Plan Card */}
          <div className="rounded-lg border border-border/50 bg-muted/20 p-3 sm:p-4">
            <p className="text-[10px] sm:text-xs text-stone uppercase tracking-widest mb-2 font-medium">
              {t.changePlan?.currentPlan || "CURRENT PLAN"}
            </p>
            <div className="flex items-baseline justify-between">
              <span className="font-serif text-base sm:text-lg text-charcoal">
                {getTierName(currentTier)}
              </span>
              {currentTier !== "free" && (
                <div className="flex items-baseline">
                  <span className="font-serif text-xl sm:text-2xl tabular-nums text-charcoal">
                    {currentPriceInfo.price}
                  </span>
                  <span className="text-stone text-xs sm:text-sm">{currentPriceInfo.label}</span>
                </div>
              )}
            </div>
          </div>

          {/* Select Target Plan Dropdown */}
          <div className="space-y-2">
            <p className="text-[10px] sm:text-xs text-stone uppercase tracking-widest font-medium">
              {t.changePlan?.selectNewPlan || "SELECT TARGET PLAN"}
            </p>
            <Select value={selectedPlanId || planOptions[0]?.id} onValueChange={setSelectedPlanId}>
              <SelectTrigger className="w-full h-11 sm:h-12 border-border bg-background ring-offset-background focus:ring-2 focus:ring-primary/20 focus:ring-offset-0 focus:border-primary/50 transition-colors">
                <SelectValue>
                  {selectedOption && (
                    <div className="flex items-center gap-2 sm:gap-3 w-full">
                      <span className="text-charcoal text-sm sm:text-base truncate">
                        {selectedOption.displayName}
                      </span>
                      <span
                        className={`text-[10px] sm:text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded-full border shrink-0 ${getDirectionChipStyles(selectedOption.direction)}`}
                      >
                        {selectedOption.directionLabel}
                      </span>
                    </div>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-background border border-border shadow-lg z-50">
                {planOptions.map((option) => (
                  <SelectItem
                    key={option.id}
                    value={option.id}
                    className="cursor-pointer py-2.5 sm:py-3 focus:bg-muted/50"
                  >
                    <div className="flex items-center gap-2 sm:gap-3 w-full">
                      <span className="text-sm sm:text-base">{option.displayName}</span>
                      <span
                        className={`text-[10px] sm:text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded-full border shrink-0 ${getDirectionChipStyles(option.direction)}`}
                      >
                        {option.directionLabel}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Target Plan Container */}
          {selectedOption && (
            <div className="space-y-3">
              {/* Target Plan Card with Value Props inside */}
              <div className="rounded-lg border border-border/50 bg-muted/10 p-3 sm:p-4">
                <p className="text-[10px] sm:text-xs text-stone uppercase tracking-widest mb-2 font-medium">
                  {t.changePlan?.targetPlan || "TARGET PLAN"}
                </p>
                <div className="flex items-baseline justify-between mb-3 sm:mb-4">
                  <span className="font-serif text-base sm:text-lg text-charcoal">
                    {getTierName(selectedOption.tier)}
                  </span>
                  <div className="flex items-baseline">
                    <span className="font-serif text-xl sm:text-2xl tabular-nums text-charcoal">
                      {selectedOption.price}
                    </span>
                    <span className="text-stone text-xs sm:text-sm">
                      {selectedOption.priceLabel}
                    </span>
                  </div>
                </div>

                {/* Value Prop Section - gold bullets, no icons, inside card */}
                <ul className="space-y-1 sm:space-y-1.5">
                  {selectedOption.valueProps.map((prop, idx) => (
                    <li
                      key={idx}
                      className="flex items-center gap-2 text-xs sm:text-sm text-primary"
                    >
                      <span className="text-primary">•</span>
                      <span>{prop}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Tips Section - warm gold container */}
              <div
                className="rounded-lg p-3 sm:p-4 text-xs sm:text-sm text-charcoal/90"
                style={{
                  backgroundColor: "rgba(194, 168, 107, 0.05)",
                  border: "1px solid rgba(194, 168, 107, 0.2)",
                }}
              >
                <p>
                  {selectedOption.tips
                    .split(/\*\*/)
                    .map((part, i) => (i % 2 === 0 ? part : <strong key={i}>{part}</strong>))}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer CTAs - Cancel on left of Confirm, aligned right */}
        <div className="shrink-0 pt-3 sm:pt-4 border-t border-border/30 flex justify-end gap-2 sm:gap-3">
          <Button
            variant="ghost"
            size="default"
            className="text-stone hover:text-charcoal px-4 sm:px-6 font-serif text-sm sm:text-base"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            {t.common?.cancel || "Cancel"}
          </Button>
          <Button
            variant="hero"
            size="default"
            className="px-4 sm:px-6 font-serif text-sm sm:text-base"
            onClick={handleConfirm}
            disabled={isProcessing || !selectedOption}
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t.common?.processing || "Processing..."}
              </>
            ) : (
              t.changePlan?.confirmChange || "Confirm Change"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
