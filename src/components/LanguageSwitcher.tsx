// Language Switcher Component
// Text-only: EN | ZH, active language is bold

import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex items-center text-sm">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setLanguage("en")}
        aria-pressed={language === "en"}
        className={cn(
          "h-11 w-11 sm:h-8 sm:w-8 transition-colors px-1",
          language === "en"
            ? "font-semibold text-charcoal"
            : "font-normal text-stone hover:text-charcoal"
        )}
      >
        EN
      </Button>
      <span aria-hidden className="text-stone mx-0.5">
        |
      </span>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setLanguage("zh")}
        aria-pressed={language === "zh"}
        className={cn(
          "h-11 w-11 sm:h-8 sm:w-8 transition-colors px-1",
          language === "zh"
            ? "font-semibold text-charcoal"
            : "font-normal text-stone hover:text-charcoal"
        )}
      >
        {"\u4E2D\u6587"}
      </Button>
    </div>
  );
}
