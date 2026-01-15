// Post-Downgrade Notice Component
// Shows persistent notification about changed limits after downgrade

import { X, AlertCircle, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageContext';
import { SubscriptionTier, UsageCounters, TierLimits } from '@/types/subscription';
import { useDowngrade } from '@/hooks/useDowngrade';

interface PostDowngradeNoticeProps {
  tier: SubscriptionTier;
  usage: UsageCounters;
  limits: TierLimits;
  previousTier?: SubscriptionTier;
  downgradeDate?: string;
  onDismiss?: () => void;
  compact?: boolean;
}

export function PostDowngradeNotice({
  tier,
  usage,
  limits,
  onDismiss,
  compact = false,
}: PostDowngradeNoticeProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { isOverLimit, getDeleteCountNeeded } = useDowngrade();

  // Type-safe access to downgrade translations
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const downgradeT = (t as any).downgrade || {};
  const actionItemsT = downgradeT.actionItems || {};

  const overLimits = isOverLimit(usage, limits);
  const hasOverLimits = overLimits.menus || overLimits.pdfs || overLimits.savedMenus;

  // Don't show if no limits exceeded
  if (!hasOverLimits) return null;

  // Get translated tier names
  const getTierName = (tierKey: SubscriptionTier): string => {
    const tiers = t.pricing?.tiers;
    if (tierKey === 'free') return tiers?.free || 'Free';
    if (tierKey === 'home_chef') return tiers?.homeChef || 'Home Chef';
    if (tierKey === 'pro_host') return tiers?.proHost || 'Pro Host';
    return tierKey;
  };

  // Get upgrade target
  const upgradeTarget = tier === 'free' ? 'home_chef' : tier === 'home_chef' ? 'pro_host' : null;

  // Build action items
  const actionItems: string[] = [];

  if (overLimits.savedMenus) {
    const deleteNeeded = getDeleteCountNeeded(usage.totalSavedMenus, limits.savedMenuLimit);
    actionItems.push(
      (actionItemsT.deleteMenus || 'You have {current} saved menus ({excess} over limit). Delete menus to save new ones.')
        .replace('{current}', String(usage.totalSavedMenus))
        .replace('{excess}', String(deleteNeeded))
        .replace('{limit}', String(limits.savedMenuLimit))
    );
  }

  if (overLimits.pdfs && limits.weeklyPdfLimit !== -1) {
    actionItems.push(
      (actionItemsT.pdfReset || "You've used {current}/{limit} PDF exports. Wait for weekly reset.")
        .replace('{current}', String(usage.weeklyPdfs))
        .replace('{limit}', String(limits.weeklyPdfLimit))
    );
  }

  if (overLimits.menus && limits.weeklyMenuLimit !== -1) {
    actionItems.push(
      (actionItemsT.menuReset || "You've used {current}/{limit} menu generations. Wait for weekly reset.")
        .replace('{current}', String(usage.weeklyMenus))
        .replace('{limit}', String(limits.weeklyMenuLimit))
    );
  }

  if (compact) {
    return (
      <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-amber-50 border border-amber-200">
        <div className="flex items-center gap-2 text-sm text-amber-800">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{actionItems[0]}</span>
        </div>
        {upgradeTarget && (
          <Button
            variant="link"
            size="sm"
            className="text-gold hover:text-gold/80 p-0 h-auto"
            onClick={() => navigate('/pricing')}
          >
            {(downgradeT.upgradeBack || 'Upgrade to {tier}').replace(
              '{tier}',
              getTierName(upgradeTarget)
            )}
          </Button>
        )}
      </div>
    );
  }

  return (
    <Alert className="border-amber-200 bg-amber-50 relative">
      {onDismiss && (
        <Button
          variant="ghost"
          size="sm"
          className="absolute top-2 right-2 h-6 w-6 p-0 text-amber-600 hover:text-amber-800"
          onClick={onDismiss}
        >
          <X className="w-4 h-4" />
        </Button>
      )}
      <AlertCircle className="h-4 w-4 text-amber-600" />
      <AlertTitle className="text-amber-800 pr-8">
        {downgradeT.limitExceededTitle || 'Some limits exceeded'}
      </AlertTitle>
      <AlertDescription className="text-amber-700">
        <div className="space-y-2 mt-2">
          {/* Preferences status - always show this positive message */}
          <p className="text-green-700 flex items-center gap-1.5">
            <span className="text-green-600">✓</span>
            {downgradeT.preferencesPreserved ||
              'Your dietary preferences and equipment settings are fully preserved.'}
          </p>

          {/* Action items */}
          {actionItems.map((item, i) => (
            <p key={i} className="flex items-start gap-1.5">
              <span className="text-amber-600">•</span>
              {item}
            </p>
          ))}

          {/* Upgrade CTA */}
          {upgradeTarget && (
            <Button
              variant="link"
              className="h-auto p-0 text-gold hover:text-gold/80 mt-2"
              onClick={() => navigate('/pricing')}
            >
              <TrendingUp className="w-4 h-4 mr-1" />
              {(downgradeT.upgradeBack || 'Upgrade back to {tier}').replace(
                '{tier}',
                getTierName(upgradeTarget)
              )}
            </Button>
          )}
        </div>
      </AlertDescription>
    </Alert>
  );
}
