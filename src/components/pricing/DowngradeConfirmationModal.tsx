// Downgrade Confirmation Modal Component
// Shows what changes and what's preserved when downgrading

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Check,
  AlertTriangle,
  Loader2,
  ChevronDown,
  Shield,
  Calendar,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/i18n/LanguageContext';
import { SubscriptionTier, getTierConfig, UsageCounters } from '@/types/subscription';
import { useDowngrade, DowngradeWarning, DowngradePreserved } from '@/hooks/useDowngrade';

interface DowngradeConfirmationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentTier: SubscriptionTier;
  targetTier: SubscriptionTier;
  usage: UsageCounters;
  currentPeriodEnd?: string | null;
  onConfirmDowngrade: () => Promise<void>;
}

export function DowngradeConfirmationModal({
  open,
  onOpenChange,
  currentTier,
  targetTier,
  usage,
  currentPeriodEnd,
  onConfirmDowngrade,
}: DowngradeConfirmationModalProps) {
  const { t } = useLanguage();
  const { validateDowngrade } = useDowngrade();
  const [isProcessing, setIsProcessing] = useState(false);

  const validation = validateDowngrade(currentTier, targetTier, usage);

  // Type-safe access to downgrade translations
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const downgradeT = (t as any).downgrade || {};
  const warningsT = downgradeT.warnings || {};
  const preservedT = downgradeT.preserved || {};

  // Get translated tier name
  const getTierName = (tier: SubscriptionTier): string => {
    const tiers = t.pricing?.tiers;
    if (tier === 'free') return tiers?.free || 'Free';
    if (tier === 'home_chef') return tiers?.homeChef || 'Home Chef';
    if (tier === 'pro_host') return tiers?.proHost || 'Pro Host';
    return tier;
  };

  // Get translated warning message
  const getWarningMessage = (warning: DowngradeWarning): string => {
    const key = warning.messageKey.split('.').pop() || '';
    let message = warningsT[key] || '';
    
    // Fallback messages
    if (!message) {
      switch (warning.type) {
        case 'saved_menus_excess':
          return `You have ${warning.messageParams?.current} saved menus. You'll keep all existing menus but won't be able to save new ones until you're under ${warning.messageParams?.limit}.`;
        case 'pdf_usage_excess':
          return `You've already exported ${warning.messageParams?.current} PDFs this week. You won't be able to export more until your weekly limit resets.`;
        case 'usage_limits_reset':
          return `Your weekly usage will reset to ${warning.messageParams?.menuLimit} menus and ${warning.messageParams?.pdfLimit} PDF per week.`;
        case 'priority_removal':
          return 'Your next menu will use standard generation speed.';
        case 'recipe_access_loss':
          return 'New recipe views will show preview content only.';
        default:
          return '';
      }
    }
    
    // Replace params in message
    if (warning.messageParams) {
      Object.entries(warning.messageParams).forEach(([paramKey, value]) => {
        message = message.replace(`{${paramKey}}`, String(value));
      });
    }
    return message;
  };

  // Get translated preserved message
  const getPreservedMessage = (preserved: DowngradePreserved): string => {
    const key = preserved.messageKey.split('.').pop() || '';
    const message = preservedT[key];
    
    // Fallback messages
    if (!message) {
      switch (preserved.type) {
        case 'saved_menus':
          return 'Keep all saved menus';
        case 'exported_pdfs':
          return 'Keep all exported PDFs';
        case 'dietary_preferences':
          return 'Keep all dietary preferences';
        case 'equipment_selections':
          return 'Keep all equipment selections';
        case 'generated_menus':
          return 'Keep all generated menus';
        default:
          return '';
      }
    }
    return message;
  };

  const handleConfirm = async () => {
    setIsProcessing(true);
    try {
      await onConfirmDowngrade();
      onOpenChange(false);
    } finally {
      setIsProcessing(false);
    }
  };

  // Format access end date
  const accessEndDate = currentPeriodEnd
    ? new Date(currentPeriodEnd).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            <ChevronDown className="w-5 h-5 text-stone" />
            {downgradeT.confirmTitle || 'Confirm Downgrade'}
          </DialogTitle>
          <DialogDescription>
            {(downgradeT.confirmSubtitle || "You're downgrading from {from} to {to}. Here's what changes:")
              .replace('{from}', getTierName(currentTier))
              .replace('{to}', getTierName(targetTier))}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Access period info for paid to paid downgrade */}
          {targetTier !== 'free' && accessEndDate && (
            <Alert className="border-gold/30 bg-gold/5">
              <Calendar className="h-4 w-4 text-gold" />
              <AlertDescription className="text-charcoal">
                {(downgradeT.accessUntil || 'Your {tier} access continues until {date}')
                  .replace('{tier}', getTierName(currentTier))
                  .replace('{date}', accessEndDate)}
              </AlertDescription>
            </Alert>
          )}

          {/* What's preserved (green checks) */}
          <div className="rounded-lg border border-green-200 bg-green-50/50 p-4 space-y-3">
            <h4 className="font-medium text-charcoal flex items-center gap-2">
              <Shield className="w-4 h-4 text-green-600" />
              {downgradeT.whatsPreserved || "What's Preserved"}
            </h4>
            <div className="space-y-2">
              {validation.preserved.map((item, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <Check className="w-4 h-4 text-green-600 flex-shrink-0" />
                  <span className="text-charcoal">{getPreservedMessage(item)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* What changes (yellow warnings) */}
          {validation.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 space-y-3">
              <h4 className="font-medium text-charcoal flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                {downgradeT.whatChanges || 'What Changes'}
              </h4>
              <div className="space-y-2">
                {validation.warnings.map((warning, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm">
                    <AlertTriangle
                      className={cn(
                        'w-4 h-4 flex-shrink-0 mt-0.5',
                        warning.severity === 'warning' ? 'text-amber-600' : 'text-stone'
                      )}
                    />
                    <span className="text-charcoal">{getWarningMessage(warning)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Effective timing */}
          <div className="rounded-lg bg-muted/50 p-4">
            <div className="flex items-center gap-2 text-sm text-charcoal">
              <Zap className="w-4 h-4 text-gold" />
              <span className="font-medium">
                {validation.effectiveImmediately
                  ? (downgradeT.effectiveImmediately || 'Changes take effect immediately')
                  : (downgradeT.effectiveAtRenewal || 'Changes take effect on {date}').replace(
                      '{date}',
                      accessEndDate || 'next billing date'
                    )}
              </span>
            </div>
          </div>

          {/* Upgrade back reminder */}
          <p className="text-xs text-center text-stone">
            {downgradeT.upgradeBackAnytime ||
              "You can upgrade back anytime from your Account or Pricing page."}
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isProcessing}>
            {t.common?.cancel || 'Cancel'}
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={isProcessing}
            className="bg-stone hover:bg-stone/90"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {downgradeT.processing || 'Processing...'}
              </>
            ) : (
              downgradeT.confirmButton || 'Confirm Downgrade'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
