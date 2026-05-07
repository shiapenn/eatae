// Change Plan Modal Component
// Redesigned with calm, quiet UI following user guidelines.
//
// ## Modification Guide
// - Plan transitions, pricing, and tip keys live in `src/config/planOptions.ts`.
// - This component is presentational: it materializes config rows into PlanOption
//   objects via i18n at render time and renders the dropdown + target-plan card.

import { useMemo, useState } from "react";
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
import {
  PLAN_ROUTES,
  VALUE_PROPS,
  getPriceForPlan,
  getPriceLabelForCycle,
  type PlanDirection,
} from "@/config/planOptions";

interface PlanOption {
  id: string;
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  displayName: string;
  price: string;
  priceLabel: string;
  direction: PlanDirection;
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
  const currentBillingCycle: BillingCycle = subscription?.billingCycle || "annual";

  const formattedEndDate = periodEndDate
    ? new Date(periodEndDate).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";

  const getTierName = (tier: SubscriptionTier): string => {
    if (tier === "free") return t.pricing?.tiers?.free || "Free";
    if (tier === "home_chef") return t.pricing?.tiers?.homeChef || "Home Chef";
    if (tier === "pro_host") return t.pricing?.tiers?.proHost || "Pro Host";
    return tier;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getChangePlanText = (key: string): string => (t.changePlan as any)?.[key] || key;

  const yearLabel = t.pricing?.year || "year";
  const monthLabel = t.pricing?.month || "month";

  const currentPriceInfo = useMemo(() => {
    if (currentTier === "free") return { price: "$0", label: "" };
    return {
      price: getPriceForPlan(currentTier, currentBillingCycle),
      label: getPriceLabelForCycle(currentBillingCycle, currentTier, yearLabel, monthLabel),
    };
  }, [currentTier, currentBillingCycle, yearLabel, monthLabel]);

  const planOptions = useMemo<PlanOption[]>(() => {
    const matchingCycle: BillingCycle = currentTier === "free" ? "annual" : currentBillingCycle;
    return PLAN_ROUTES.filter(
      (route) => route.fromTier === currentTier && route.fromCycle === matchingCycle
    ).map((route) => {
      const price = getPriceForPlan(route.toTier, route.toCycle);
      const priceLabel = getPriceLabelForCycle(route.toCycle, route.toTier, yearLabel, monthLabel);
      const tierName = getTierName(route.toTier);
      const displayName =
        route.toTier === "free" ? tierName : `${tierName} · ${price}${priceLabel}`;
      const directionLabel = getChangePlanText(
        route.direction === "upgrade"
          ? "directionUpgrade"
          : route.direction === "downgrade"
            ? "directionDowngrade"
            : "directionSwitch"
      );
      const tipsRaw = getChangePlanText(route.tipsKey);
      const tips = tipsRaw.replace("{date}", formattedEndDate);
      return {
        id: route.id,
        tier: route.toTier,
        billingCycle: route.toCycle,
        displayName,
        price,
        priceLabel,
        direction: route.direction,
        directionLabel,
        valueProps: VALUE_PROPS[route.toTier].map((k) => getChangePlanText(k)),
        tips,
        isIntervalDowngrade: route.isIntervalDowngrade,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTier, currentBillingCycle, formattedEndDate, t, yearLabel, monthLabel]);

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

  const getDirectionChipStyles = (direction: PlanDirection) => {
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

          {/* Select Target Plan */}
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

          {/* Target Plan Card */}
          {selectedOption && (
            <div className="space-y-3">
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
