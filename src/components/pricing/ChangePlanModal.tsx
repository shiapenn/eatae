// Change Plan Modal Component
// Redesigned with calm, quiet UI following user guidelines.
//
// ## Modification Guide
// - Plan transitions, pricing, and tip keys live in `src/config/planOptions.ts`.
// - This component is presentational: it materializes config rows into PlanOption
//   objects via i18n at render time and renders the dropdown + target-plan card.

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDate } from "@/lib/localeFormat";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Notification } from "@/components/ui/alert";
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
  type ChangePlanTextKey,
  type PlanDirection,
} from "@/config/planOptions";
import { PlanCard } from "./PlanCard";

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
  scheduledChange?: {
    tier: string;
    billingCycle: BillingCycle;
    effectiveAt: string;
  } | null;
  onCancelScheduledChange?: () => Promise<boolean | void>;
  /** Optional route ID from PLAN_ROUTES to pre-select when opening (e.g. "pro_host_annual"). */
  initialPlanId?: string;
  periodEndDate?: string;
}

export function ChangePlanModal({
  open,
  onOpenChange,
  subscription,
  onConfirmChange,
  scheduledChange = null,
  onCancelScheduledChange,
  initialPlanId,
  periodEndDate,
}: ChangePlanModalProps) {
  const { t, language } = useLanguage();
  const [selectedPlanId, setSelectedPlanId] = useState<string>(initialPlanId ?? "");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isCancelingScheduled, setIsCancelingScheduled] = useState(false);
  const confirmInFlightRef = useRef(false);
  const cancelInFlightRef = useRef(false);
  const isBusy = isProcessing || isCancelingScheduled;

  useEffect(() => {
    if (open) {
      setSelectedPlanId(initialPlanId ?? "");
    }
  }, [open, initialPlanId]);

  const currentTier = subscription?.tier || "free";
  const currentBillingCycle: BillingCycle = subscription?.billingCycle || "annual";

  const formattedEndDate = periodEndDate ? (formatDate(periodEndDate, language) ?? "") : "";

  const getTierName = (tier: SubscriptionTier): string => {
    if (tier === "free") return t.pricing?.tiers?.free;
    if (tier === "home_chef") return t.pricing?.tiers?.homeChef;
    if (tier === "pro_host") return t.pricing?.tiers?.proHost;
    return tier;
  };

  const getChangePlanText = (key: ChangePlanTextKey): string => t.changePlan[key];

  const yearLabel = t.pricing?.year || "year";
  const monthLabel = t.pricing?.month || "month";

  const currentPriceInfo = useMemo(() => {
    if (currentTier === "free")
      return { price: getPriceForPlan("free", "monthly", language), label: "" };
    return {
      price: getPriceForPlan(currentTier, currentBillingCycle, language),
      label: getPriceLabelForCycle(currentBillingCycle, currentTier, yearLabel, monthLabel),
    };
  }, [currentTier, currentBillingCycle, yearLabel, monthLabel]);

  const planOptions = useMemo<PlanOption[]>(() => {
    const matchingCycle: BillingCycle = currentTier === "free" ? "annual" : currentBillingCycle;
    return PLAN_ROUTES.filter(
      (route) => route.fromTier === currentTier && route.fromCycle === matchingCycle
    ).map((route) => {
      const price = getPriceForPlan(route.toTier, route.toCycle, language);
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
  }, [currentTier, currentBillingCycle, formattedEndDate, t, yearLabel, monthLabel]);

  const selectedOption = planOptions.find((o) => o.id === selectedPlanId) || planOptions[0];

  const handleConfirm = async () => {
    if (!selectedOption || confirmInFlightRef.current || isBusy) return;
    confirmInFlightRef.current = true;
    setIsProcessing(true);
    try {
      await onConfirmChange(
        selectedOption.tier,
        selectedOption.billingCycle,
        selectedOption.isIntervalDowngrade
      );
      onOpenChange(false);
    } finally {
      confirmInFlightRef.current = false;
      setIsProcessing(false);
    }
  };

  const handleKeepCurrentPlan = async () => {
    if (!onCancelScheduledChange || cancelInFlightRef.current || isBusy) return;
    cancelInFlightRef.current = true;
    setIsCancelingScheduled(true);
    try {
      const ok = await onCancelScheduledChange();
      if (ok !== false) {
        onOpenChange(false);
      }
    } finally {
      cancelInFlightRef.current = false;
      setIsCancelingScheduled(false);
    }
  };

  const getDirectionChipStyles = (direction: PlanDirection) => {
    switch (direction) {
      case "upgrade":
        return "bg-primary/10 text-gold-text border-primary/20";
      case "downgrade":
        return "bg-muted text-stone border-border/50";
      case "switch":
        return "bg-muted/50 text-caption border-border/40";
      default:
        return "bg-muted text-stone border-border/50";
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-dialog-viewport max-w-md sm:max-w-lg max-h-content-viewport overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="shrink-0 pb-2">
          <DialogTitle className="font-serif text-xl text-charcoal">
            {t.changePlan?.title}
          </DialogTitle>
          <DialogDescription className="text-stone text-sm">
            {t.changePlan?.subtitle}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Current Plan Card */}
          <PlanCard
            label={t.changePlan?.currentPlan}
            planName={getTierName(currentTier)}
            price={currentTier !== "free" ? currentPriceInfo.price : undefined}
            priceLabel={currentTier !== "free" ? currentPriceInfo.label : undefined}
            tone="muted"
          >
            {scheduledChange && onCancelScheduledChange && (
              <div className="mt-3 pt-3 border-t border-border/40">
                <Button
                  type="button"
                  variant="outline"
                  size="default"
                  className="w-full sm:w-auto min-h-11 h-auto py-2 px-4 font-serif whitespace-normal text-center"
                  data-loading={isCancelingScheduled ? "true" : undefined}
                  aria-busy={isCancelingScheduled ? true : undefined}
                  onClick={() => void handleKeepCurrentPlan()}
                  disabled={isBusy}
                >
                  {isCancelingScheduled && (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                  )}
                  <span>{t.billing.keepCurrentPlan}</span>
                </Button>
              </div>
            )}
          </PlanCard>

          {/* Select Target Plan */}
          <div className="space-y-2">
            <p className="text-xs sm:text-sm text-stone uppercase tracking-widest font-medium">
              {t.changePlan?.selectNewPlan}
            </p>
            <Select value={selectedPlanId || planOptions[0]?.id} onValueChange={setSelectedPlanId}>
              <SelectTrigger className="w-full h-11 sm:h-12 bg-background">
                <SelectValue>
                  {selectedOption && (
                    <div className="flex items-center gap-2 sm:gap-3 w-full">
                      <span className="text-charcoal text-sm sm:text-base truncate">
                        {selectedOption.displayName}
                      </span>
                      <span
                        className={`text-xs sm:text-sm font-medium px-1.5 sm:px-2 py-0.5 rounded-full border shrink-0 ${getDirectionChipStyles(selectedOption.direction)}`}
                      >
                        {selectedOption.directionLabel}
                      </span>
                    </div>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-background border border-border shadow-lg z-modal">
                {planOptions.map((option) => (
                  <SelectItem
                    key={option.id}
                    value={option.id}
                    className="cursor-pointer py-2.5 sm:py-3 focus:bg-muted/50"
                  >
                    <div className="flex items-center gap-2 sm:gap-3 w-full">
                      <span className="text-sm sm:text-base">{option.displayName}</span>
                      <span
                        className={`text-xs sm:text-sm font-medium px-1.5 sm:px-2 py-0.5 rounded-full border shrink-0 ${getDirectionChipStyles(option.direction)}`}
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
              <PlanCard
                label={t.changePlan?.targetPlan}
                planName={getTierName(selectedOption.tier)}
                price={selectedOption.price}
                priceLabel={selectedOption.priceLabel}
                valueProps={selectedOption.valueProps}
                tone="subtle"
              />
              {selectedOption.tier !== "free" && (
                <p className="text-xs text-muted-foreground">{t.pricing.taxNotice}</p>
              )}

              <Notification variant="info">
                <p>
                  {selectedOption.tips
                    .split(/\*\*/)
                    .map((part, i) => (i % 2 === 0 ? part : <strong key={i}>{part}</strong>))}
                </p>
              </Notification>
            </div>
          )}
        </div>

        <div className="shrink-0 pt-3 sm:pt-4 border-t border-border/30 flex justify-end gap-2 sm:gap-3">
          <Button
            variant="ghost"
            size="default"
            className="text-stone hover:text-charcoal px-4 sm:px-6 font-serif text-sm sm:text-base"
            onClick={() => onOpenChange(false)}
            disabled={isBusy}
          >
            {t.common?.cancel}
          </Button>
          <Button
            variant="hero"
            size="default"
            className="px-4 sm:px-6 font-serif text-sm sm:text-base"
            data-loading={isProcessing ? "true" : undefined}
            aria-busy={isProcessing ? true : undefined}
            onClick={handleConfirm}
            disabled={isBusy || !selectedOption}
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t.common?.processing}
              </>
            ) : (
              t.changePlan?.confirmChange
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
