// Downgrade to Free Modal Component
// Shows immediate downgrade messaging when downgrading to Free tier

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Subscription, getTierConfig } from '@/types/subscription';
import { AlertCircle, ArrowDown, Loader2 } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

interface DowngradeToFreeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription;
  onConfirmDowngrade: () => Promise<void>;
}

export function DowngradeToFreeModal({
  open,
  onOpenChange,
  subscription,
  onConfirmDowngrade,
}: DowngradeToFreeModalProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const { t } = useLanguage();
  
  const currentTierName = getTierConfig(subscription.tier).name;

  const handleDowngrade = async () => {
    setIsProcessing(true);
    try {
      await onConfirmDowngrade();
      onOpenChange(false);
    } finally {
      setIsProcessing(false);
    }
  };

  const downgrade = t.pricing?.downgrade;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            <ArrowDown className="w-5 h-5 text-stone" />
            {downgrade?.title || 'Downgrade to Free'}
          </DialogTitle>
          <DialogDescription>
            {downgrade?.subtitle || `You're currently on ${currentTierName}. Are you sure you want to downgrade?`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="space-y-2 text-sm">
                <p className="font-medium text-amber-800">
                  {downgrade?.immediateChanges || "You'll immediately become a Free user with:"}
                </p>
                <ul className="list-disc list-inside text-amber-700 space-y-1">
                  <li>{downgrade?.limit1 || '8 menu generations/week'}</li>
                  <li>{downgrade?.limit2 || 'Teaser-only recipes (no full recipes)'}</li>
                  <li>{downgrade?.limit3 || '1 watermarked PDF export/week'}</li>
                  <li>{downgrade?.limit4 || '3 saved menus limit'}</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="bg-muted/50 rounded-lg p-4 space-y-2">
            <p className="text-sm font-medium text-charcoal">
              {downgrade?.dataPreserved || 'Your data is preserved:'}
            </p>
            <ul className="text-sm text-stone space-y-1">
              <li>✓ {downgrade?.preservedMenus || 'All saved menus remain accessible (view only if over limit)'}</li>
              <li>✓ {downgrade?.preservedPdfs || 'Previously exported PDFs still available'}</li>
              <li>✓ {downgrade?.preservedPrefs || 'Dietary preferences and settings saved'}</li>
            </ul>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isProcessing}>
            {downgrade?.keepPlan || 'Keep Current Plan'}
          </Button>
          <Button 
            variant="secondary"
            onClick={handleDowngrade} 
            disabled={isProcessing}
            className="bg-stone/10 hover:bg-stone/20 text-charcoal"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {downgrade?.processing || 'Processing...'}
              </>
            ) : (
              downgrade?.confirm || 'Downgrade to Free'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
