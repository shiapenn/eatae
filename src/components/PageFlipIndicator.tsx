import { useLanguage } from '@/i18n/LanguageContext';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface PageFlipIndicatorProps {
  onClick: () => void;
}

export function PageFlipIndicator({ onClick }: PageFlipIndicatorProps) {
  const { t } = useLanguage();

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onClick}
            className="fixed bottom-0 right-0 z-50 w-14 h-14 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded-tl-lg"
            aria-label={t.hero.flipTooltip}
          >
            {/* Paper curl effect */}
            <div className="absolute inset-0 overflow-hidden">
              {/* Base corner */}
              <div 
                className="absolute bottom-0 right-0 w-14 h-14 transition-all duration-300 ease-out group-hover:w-16 group-hover:h-16"
                style={{
                  background: `linear-gradient(
                    135deg, 
                    transparent 50%, 
                    hsl(var(--muted)) 50%, 
                    hsl(var(--muted)) 60%, 
                    hsl(var(--stone-light)) 60%
                  )`,
                  boxShadow: '-2px -2px 5px rgba(0,0,0,0.1)',
                }}
              />
              {/* Curl shadow */}
              <div 
                className="absolute bottom-0 right-0 w-12 h-12 transition-all duration-300 ease-out group-hover:w-14 group-hover:h-14"
                style={{
                  background: `linear-gradient(
                    135deg, 
                    transparent 45%, 
                    rgba(0,0,0,0.05) 50%, 
                    transparent 55%
                  )`,
                }}
              />
              {/* Subtle page line */}
              <div 
                className="absolute bottom-[8px] right-[8px] w-10 h-px bg-stone/30 rotate-45 origin-center transition-all duration-300 group-hover:w-12"
              />
            </div>
          </button>
        </TooltipTrigger>
        <TooltipContent side="left" className="bg-card text-card-foreground border-border">
          <p className="text-sm">{t.hero.flipTooltip}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
