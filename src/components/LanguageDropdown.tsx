// Language Dropdown Component
// Dropdown menu style for language selection

import { ChevronDown } from "lucide-react";
import { useLanguage, SiteLanguage } from "@/i18n/LanguageContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface LanguageDropdownProps {
  className?: string;
}

const languages: { key: SiteLanguage; label: string }[] = [
  { key: "en", label: "English" },
  { key: "zh", label: "中文" },
];

export function LanguageDropdown({ className }: LanguageDropdownProps) {
  const { language, setLanguage } = useLanguage();

  const currentLang = languages.find((l) => l.key === language) || languages[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex items-center gap-1 font-serif text-xs text-stone hover:text-charcoal underline-offset-4 hover:underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm",
          className
        )}
        aria-label="Language"
      >
        <span>{currentLang.key === "en" ? "EN" : "中文"}</span>
        <ChevronDown className="h-3 w-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-32">
        {languages.map((lang) => (
          <DropdownMenuItem
            key={lang.key}
            onClick={() => setLanguage(lang.key)}
            className={cn("cursor-pointer", language === lang.key && "bg-muted font-medium")}
          >
            {lang.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
