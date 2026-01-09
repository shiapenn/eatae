import { AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/lib/utils';

interface RecipeSafetyBannerProps {
  className?: string;
}

export function RecipeSafetyBanner({ className }: RecipeSafetyBannerProps) {
  const { t } = useLanguage();
  const [isMinimized, setIsMinimized] = useState(false);

  // Check if user has seen the banner before in this session
  const hasSeenBanner = sessionStorage.getItem('recipe_safety_banner_seen');

  const handleMinimize = () => {
    setIsMinimized(true);
    sessionStorage.setItem('recipe_safety_banner_seen', 'true');
  };

  if (isMinimized && hasSeenBanner) {
    return (
      <button
        onClick={() => setIsMinimized(false)}
        className={cn(
          "w-full flex items-center justify-center gap-2 px-4 py-2 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs",
          className
        )}
      >
        <AlertTriangle className="w-3 h-3" />
        <span>{t.legal.safetyNotice}</span>
        <ChevronDown className="w-3 h-3 ml-1" />
      </button>
    );
  }

  return (
    <div
      className={cn(
        "w-full px-4 py-3 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800",
        className
      )}
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-amber-800 dark:text-amber-200 text-sm">
            {t.legal.safetyFirst}
          </h4>
          <p className="text-xs text-amber-700 dark:text-amber-300 mt-1 leading-relaxed">
            {t.legal.safetyBannerText}
          </p>
        </div>
        <button
          onClick={handleMinimize}
          className="flex-shrink-0 p-1 text-amber-600 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-200 transition-colors"
          aria-label={t.common.close}
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
