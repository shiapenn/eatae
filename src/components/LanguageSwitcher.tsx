// Language Switcher Component
// Text-only: EN | ZH, active language is bold

import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";

export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex items-center text-sm">
      <button
        onClick={() => setLanguage("en")}
        className={cn(
          "transition-colors px-1",
          language === "en"
            ? "font-semibold text-charcoal"
            : "font-normal text-stone hover:text-charcoal"
        )}
      >
        EN
      </button>
      <span className="text-stone/40 mx-0.5">|</span>
      <button
        onClick={() => setLanguage("zh")}
        className={cn(
          "transition-colors px-1",
          language === "zh"
            ? "font-semibold text-charcoal"
            : "font-normal text-stone hover:text-charcoal"
        )}
      >
        {"\u4E2D\u6587"}
      </button>
    </div>
  );
}
