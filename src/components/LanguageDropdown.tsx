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
import { Button } from "@/components/ui/button";

interface LanguageDropdownProps {
  className?: string;
}

const languages: { key: SiteLanguage; label: string }[] = [
  { key: "en", label: "English" },
  { key: "zh", label: "中文" },
];

export function LanguageDropdown({ className }: LanguageDropdownProps) {
  const { language, setLanguage, t } = useLanguage();

  const currentLang = languages.find((l) => l.key === language) || languages[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            "h-11 min-w-11 sm:h-8 sm:min-w-8 px-2 font-serif text-xs text-stone",
            className
          )}
          aria-label={t.common.language}
        >
          <span>{currentLang.key === "en" ? "EN" : "中文"}</span>
          <ChevronDown className="h-3 w-3" />
        </Button>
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
