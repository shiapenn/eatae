// Upgrade Modal Component
// Shows pricing options when user hits a limit

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { PricingSection } from "./PricingSection";
import { SubscriptionTier } from "@/types/subscription";
import { useLanguage } from "@/i18n/LanguageContext";
import { Notification } from "@/components/ui/alert";

interface UpgradeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason?: string;
  currentTier?: SubscriptionTier;
  onSelectTier: (tierId: SubscriptionTier, isAnnual: boolean) => void;
}

export function UpgradeModal({
  open,
  onOpenChange,
  reason,
  currentTier,
  onSelectTier,
}: UpgradeModalProps) {
  const { t } = useLanguage();
  const handleSelectTier = (tierId: SubscriptionTier, isAnnual: boolean) => {
    onSelectTier(tierId, isAnnual);
    // Note: In a real implementation, this would trigger Stripe checkout
    // For now, we'll show a toast in the parent component
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-content-viewport overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-serif text-charcoal flex items-center gap-2">
            {t.changePlan.title}
          </DialogTitle>
          {reason && (
            <DialogDescription asChild>
              <Notification variant="info">{reason}</Notification>
            </DialogDescription>
          )}
        </DialogHeader>

        <PricingSection currentTier={currentTier} onSelectTier={handleSelectTier} compact={false} />
      </DialogContent>
    </Dialog>
  );
}
