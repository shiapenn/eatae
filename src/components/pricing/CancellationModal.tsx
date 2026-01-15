// Cancellation Modal Component
// Shows refund eligibility and confirmation with i18n support
// Focus on: "Keep features until billing period ends, then become Free"

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Subscription, getTierConfig } from '@/types/subscription';
import { Check, X, AlertTriangle, Loader2, Calendar } from 'lucide-react';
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

  const tierName = getTierConfig(subscription.tier).name;

  // Calculate refund eligibility
  const subscriptionStart = subscription.currentPeriodStart 
    ? new Date(subscription.currentPeriodStart) 
    : new Date(subscription.canceledAt || Date.now());
  const daysSinceSignup = Math.floor((Date.now() - subscriptionStart.getTime()) / (1000 * 60 * 60 * 24));
  
  const isWithin30Days = daysSinceSignup <= 30;
  const hasLowPdfUsage = pdfExportsUsed <= 3;
  const isRefundEligible = isWithin30Days && hasLowPdfUsage;

  // Calculate access end date
  const accessEndDate = subscription.currentPeriodEnd 
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'the end of your billing period';

  const handleCancel = async () => {
    setIsProcessing(true);
    try {
      await onConfirmCancel();
      onOpenChange(false);
    } finally {
      setIsProcessing(false);
    }
  };

  const cancellation = t.pricing?.cancellation;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-gold" />
            {cancellation?.title || 'Cancel Subscription'}
          </DialogTitle>
          <DialogDescription>
            {cancellation?.subtitle || "We're sorry to see you go. Please review the details below."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Main message - focus on keeping access until period ends */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <Calendar className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-blue-800">
                  {cancellation?.keepFeatures || `You'll keep ${tierName} features until`}
                </p>
                <p className="text-lg font-semibold text-blue-900">{accessEndDate}</p>
                <p className="text-sm text-blue-700">
                  {cancellation?.thenBecomeFree || 'Then automatically become a Free user.'}
                </p>
              </div>
            </div>
          </div>

          {/* Refund eligibility section */}
          <div className="border rounded-lg p-4 space-y-3">
            <h4 className="font-medium text-charcoal">{cancellation?.refundEligibility || 'Refund Eligibility'}</h4>
            
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                {isWithin30Days ? <Check className="w-4 h-4 text-green-600" /> : <X className="w-4 h-4 text-destructive" />}
                <span className={cn(isWithin30Days ? "text-charcoal" : "text-stone")}>
                  {cancellation?.within30Days || 'Within 30 days of signup'} ({daysSinceSignup} {cancellation?.days || 'days'})
                </span>
              </div>
              
              <div className="flex items-center gap-2 text-sm">
                {hasLowPdfUsage ? <Check className="w-4 h-4 text-green-600" /> : <X className="w-4 h-4 text-destructive" />}
                <span className={cn(hasLowPdfUsage ? "text-charcoal" : "text-stone")}>
                  {cancellation?.pdfExportsUsed || '3 or fewer PDF exports used'} ({pdfExportsUsed} {cancellation?.used || 'used'})
                </span>
              </div>
            </div>

            <div className={cn("rounded-md p-3 text-sm", isRefundEligible ? "bg-green-50 text-green-800" : "bg-muted text-stone")}>
              {isRefundEligible ? (
                <p>✅ {cancellation?.eligibleForRefund || "You're eligible for a full refund. We'll process it within 5-7 business days."}</p>
              ) : (
                <p>{cancellation?.notEligible || "Your subscription doesn't qualify for a refund, but you'll retain full access until"} {accessEndDate}.</p>
              )}
            </div>
          </div>

          <p className="text-xs text-center text-stone">
            <a href="/legal/refund" className="text-gold hover:underline">
              {cancellation?.viewRefundPolicy || 'View full Refund Policy'}
            </a>
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isProcessing}>
            {cancellation?.keepSubscription || 'Keep Subscription'}
          </Button>
          <Button 
            variant="secondary" 
            onClick={handleCancel} 
            disabled={isProcessing}
            className="bg-stone/10 hover:bg-stone/20 text-charcoal"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {cancellation?.processing || 'Processing...'}
              </>
            ) : (
              cancellation?.cancelAnyway || 'Cancel Subscription'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
