// Cancellation Modal Component
// In-app cancellation with refund eligibility display

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Subscription } from '@/types/subscription';
import { Check, X, AlertTriangle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/i18n/LanguageContext';

interface CancellationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription;
  pdfExportsUsed: number;
  onConfirmCancel: () => Promise<void>;
}

export function CancellationModal({
  open,
  onOpenChange,
  subscription,
  pdfExportsUsed,
  onConfirmCancel,
}: CancellationModalProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const { t } = useLanguage();
  const cancellationT = t.cancellation;

  // Calculate refund eligibility (client-side preview - server validates)
  const subscriptionStart = subscription.currentPeriodStart 
    ? new Date(subscription.currentPeriodStart) 
    : new Date(subscription.canceledAt || Date.now());
  const daysSinceSignup = Math.floor((Date.now() - subscriptionStart.getTime()) / (1000 * 60 * 60 * 24));
  
  const isWithin30Days = daysSinceSignup <= 30;
  const hasLowPdfUsage = pdfExportsUsed <= 3;
  const isRefundEligible = isWithin30Days && hasLowPdfUsage;

  // Calculate access end date with i18n support
  const { language } = useLanguage();
  
  // Format the access end date - always show a concrete date
  const formatAccessEndDate = (): string => {
    let endDate: Date;
    
    if (subscription.currentPeriodEnd) {
      endDate = new Date(subscription.currentPeriodEnd);
    } else if (subscription.canceledAt) {
      // If cancelled but no period end, use 30 days from cancellation
      endDate = new Date(new Date(subscription.canceledAt).getTime() + 30 * 24 * 60 * 60 * 1000);
    } else {
      // Fallback to 30 days from now
      endDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }
    
    // Check for invalid date
    if (isNaN(endDate.getTime())) {
      endDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }
    
    return endDate.toLocaleDateString(
      language === 'zh' ? 'zh-CN' : 'en-US', 
      { month: 'long', day: 'numeric', year: 'numeric' }
    );
  };
  
  const accessEndDate = formatAccessEndDate();

  const handleCancel = async () => {
    setIsProcessing(true);
    try {
      await onConfirmCancel();
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-gold" />
            {cancellationT.title}
          </DialogTitle>
          <DialogDescription>
            {cancellationT.subtitle}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Access end date */}
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm text-charcoal">
              {cancellationT.accessContinuesUntil} <strong>{accessEndDate}</strong>
            </p>
          </div>

          {/* Refund eligibility */}
          <div className="border rounded-lg p-4 space-y-3">
            <h4 className="font-medium text-charcoal">{cancellationT.refundEligibility}</h4>
            
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                {isWithin30Days ? (
                  <Check className="w-4 h-4 text-green-600" />
                ) : (
                  <X className="w-4 h-4 text-destructive" />
                )}
                <span className={cn(isWithin30Days ? "text-charcoal" : "text-stone")}>
                  {cancellationT.within30Days} ({daysSinceSignup} {cancellationT.days})
                </span>
              </div>
              
              <div className="flex items-center gap-2 text-sm">
                {hasLowPdfUsage ? (
                  <Check className="w-4 h-4 text-green-600" />
                ) : (
                  <X className="w-4 h-4 text-destructive" />
                )}
                <span className={cn(hasLowPdfUsage ? "text-charcoal" : "text-stone")}>
                  {cancellationT.pdfExportsLimit} ({pdfExportsUsed} {cancellationT.used})
                </span>
              </div>
            </div>

            <div className={cn(
              "rounded-md p-3 text-sm",
              isRefundEligible ? "bg-green-50 text-green-800" : "bg-muted text-stone"
            )}>
              {isRefundEligible ? (
                <p>✅ {cancellationT.eligibleForRefund}</p>
              ) : (
                <p>{cancellationT.notEligibleForRefund} {accessEndDate}.</p>
              )}
            </div>
          </div>

          {/* Policy link */}
          <p className="text-xs text-center text-stone">
            <a href="/legal/refund" className="text-gold hover:underline">
              {cancellationT.viewRefundPolicy}
            </a>
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            {cancellationT.keepSubscription}
          </Button>
          <Button
            variant="destructive"
            onClick={handleCancel}
            disabled={isProcessing}
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {cancellationT.processing}
              </>
            ) : (
              cancellationT.cancelAnyway
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
