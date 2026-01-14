// Usage Display Component
// Shows current usage progress bars - separates weekly vs total limits

import { Progress } from '@/components/ui/progress';
import { UsageCounters, TierLimits } from '@/types/subscription';
import { cn } from '@/lib/utils';

interface UsageDisplayProps {
  usage: UsageCounters;
  limits: TierLimits;
  compact?: boolean;
  showWeeklyOnly?: boolean; // Only show weekly metrics
}

interface UsageBarProps {
  label: string;
  current: number;
  max: number;
  unit: string;
  compact?: boolean;
}

function UsageBar({ label, current, max, unit, compact }: UsageBarProps) {
  const isUnlimited = max === -1;
  const percentage = isUnlimited ? 0 : Math.min((current / max) * 100, 100);
  const isNearLimit = !isUnlimited && percentage >= 80;
  const isAtLimit = !isUnlimited && current >= max;

  return (
    <div className={cn("space-y-1", compact ? "text-xs" : "text-sm")}>
      <div className="flex justify-between">
        <span className="text-stone">{label}</span>
        <span className={cn(
          "font-medium",
          isAtLimit ? "text-destructive" : isNearLimit ? "text-gold" : "text-charcoal"
        )}>
          {current}{isUnlimited ? '' : ` / ${max}`} {unit}
          {isUnlimited && <span className="text-stone ml-1">(unlimited)</span>}
        </span>
      </div>
      {!isUnlimited && (
        <Progress 
          value={percentage} 
          className={cn(
            "h-2",
            isAtLimit ? "[&>div]:bg-destructive" : isNearLimit ? "[&>div]:bg-gold" : ""
          )}
        />
      )}
    </div>
  );
}

// Weekly usage display (resets every Monday)
export function UsageDisplay({ usage, limits, compact = false, showWeeklyOnly = false }: UsageDisplayProps) {
  return (
    <div className={cn("space-y-4", compact && "space-y-2")}>
      <UsageBar
        label="Menu generations"
        current={usage.weeklyMenus}
        max={limits.weeklyMenuLimit}
        unit="this week"
        compact={compact}
      />
      <UsageBar
        label="PDF exports"
        current={usage.weeklyPdfs}
        max={limits.weeklyPdfLimit}
        unit="this week"
        compact={compact}
      />
      {/* Saved menus is NOT a weekly limit - show only when not weekly-only mode */}
      {!showWeeklyOnly && (
        <UsageBar
          label="Saved menus"
          current={usage.totalSavedMenus}
          max={limits.savedMenuLimit}
          unit="total"
          compact={compact}
        />
      )}
    </div>
  );
}

// Separate component for total/permanent limits like saved menus
interface TotalLimitsDisplayProps {
  usage: UsageCounters;
  limits: TierLimits;
  compact?: boolean;
}

export function TotalLimitsDisplay({ usage, limits, compact = false }: TotalLimitsDisplayProps) {
  return (
    <div className={cn("space-y-4", compact && "space-y-2")}>
      <UsageBar
        label="Saved menus"
        current={usage.totalSavedMenus}
        max={limits.savedMenuLimit}
        unit="total"
        compact={compact}
      />
    </div>
  );
}
