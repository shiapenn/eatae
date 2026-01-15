// Cancellation Modal Component
// Shows refund eligibility and confirmation

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Subscription } from '@/types/subscription';
import { Check, X, AlertTriangle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-gold" />
            Cancel Subscription
          </DialogTitle>
          <DialogDescription>
            We're sorry to see you go. Please review the details below.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Access end date */}
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm text-charcoal">
              Your access will continue until <strong>{accessEndDate}</strong>
            </p>
          </div>

          {/* Refund eligibility */}
          <div className="border rounded-lg p-4 space-y-3">
            <h4 className="font-medium text-charcoal">Refund Eligibility</h4>
            
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                {isWithin30Days ? (
                  <Check className="w-4 h-4 text-green-600" />
                ) : (
                  <X className="w-4 h-4 text-destructive" />
                )}
                <span className={cn(isWithin30Days ? "text-charcoal" : "text-stone")}>
                  Within 30 days of signup ({daysSinceSignup} days)
                </span>
              </div>
              
              <div className="flex items-center gap-2 text-sm">
                {hasLowPdfUsage ? (
                  <Check className="w-4 h-4 text-green-600" />
                ) : (
                  <X className="w-4 h-4 text-destructive" />
                )}
                <span className={cn(hasLowPdfUsage ? "text-charcoal" : "text-stone")}>
                  3 or fewer PDF exports used ({pdfExportsUsed} used)
                </span>
              </div>
            </div>

            <div className={cn(
              "rounded-md p-3 text-sm",
              isRefundEligible ? "bg-green-50 text-green-800" : "bg-muted text-stone"
            )}>
              {isRefundEligible ? (
                <p>✅ You're eligible for a full refund. We'll process it within 5-7 business days.</p>
              ) : (
                <p>Your subscription doesn't qualify for a refund, but you'll retain access until {accessEndDate}.</p>
              )}
            </div>
          </div>

          {/* Policy link */}
          <p className="text-xs text-center text-stone">
            <a href="/legal/refund" className="text-gold hover:underline">
              View full Refund Policy
            </a>
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            Keep Subscription
          </Button>
          <Button
            variant="destructive"
            onClick={handleCancel}
            disabled={isProcessing}
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Processing...
              </>
            ) : (
              'Cancel Anyway'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
