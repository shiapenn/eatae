import { ChevronDown } from "lucide-react";
import { Notification } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
      <Button
        variant="outline"
        onClick={() => setIsMinimized(false)}
        className={cn(
          "w-full flex items-center justify-center gap-2 px-4 py-2 bg-warning-subtle border-b border-warning/40 text-warning-foreground text-xs",
          className
        )}
      >
        <span>{t.legal.safetyNotice}</span>
        <ChevronDown className="w-3 h-3 ml-1" />
      </Button>
    );
  }

  return (
    <div className={className}>
      <Notification
        variant="warning"
        title={t.legal.safetyFirst}
        dismissLabel={t.common.close}
        onDismiss={handleMinimize}
      >
        {t.legal.safetyBannerText}
      </Notification>
    </div>
  );
}
