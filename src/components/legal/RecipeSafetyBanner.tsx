import { AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";

interface RecipeSafetyBannerProps {
  className?: string;
}

export function RecipeSafetyBanner({ className }: RecipeSafetyBannerProps) {
  const { t } = useLanguage();
  const [isMinimized, setIsMinimized] = useState(false);

  // Check if user has seen the banner before in this session
  const hasSeenBanner = sessionStorage.getItem("recipe_safety_banner_seen");

  const handleMinimize = () => {
    setIsMinimized(true);
    sessionStorage.setItem("recipe_safety_banner_seen", "true");
  };

  if (isMinimized && hasSeenBanner) {
    return (
      <button
        onClick={() => setIsMinimized(false)}
        className={cn(
          "w-full flex items-center justify-center gap-2 px-4 py-2 bg-warning-subtle border-b border-warning/40 text-warning-foreground text-xs",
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
        "w-full px-4 py-3 bg-warning-subtle border-b border-warning/40",
        className
      )}
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-warning flex-shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-warning-foreground text-sm">
            {t.legal.safetyFirst}
          </h4>
          <p className="text-xs text-warning-foreground/80 mt-1 leading-relaxed">
            {t.legal.safetyBannerText}
          </p>
        </div>
        <button
          onClick={handleMinimize}
          className="flex-shrink-0 p-1 text-warning hover:text-warning-foreground transition-colors"
          aria-label={t.common.close}
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
