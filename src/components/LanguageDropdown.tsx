// Language Dropdown Component
// Dropdown menu style for language selection

import { ChevronDown } from 'lucide-react';
import { useLanguage, SiteLanguage } from '@/i18n/LanguageContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

interface LanguageDropdownProps {
  className?: string;
}

const languages: { key: SiteLanguage; label: string; flag: string }[] = [
  { key: 'en', label: 'English', flag: '🇺🇸' },
  { key: 'zh', label: '中文', flag: '🇨🇳' },
];

export function LanguageDropdown({ className }: LanguageDropdownProps) {
  const { language, setLanguage } = useLanguage();
  
  const currentLang = languages.find(l => l.key === language) || languages[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger 
        className={cn(
          "flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors focus:outline-none",
          className
        )}
      >
        <span>{currentLang.flag}</span>
        <span>{currentLang.key === 'en' ? 'EN' : '中文'}</span>
        <ChevronDown className="h-3 w-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[120px]">
        {languages.map((lang) => (
          <DropdownMenuItem
            key={lang.key}
            onClick={() => setLanguage(lang.key)}
            className={cn(
              "cursor-pointer",
              language === lang.key && "bg-muted font-medium"
            )}
          >
            <span className="mr-2">{lang.flag}</span>
            {lang.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
