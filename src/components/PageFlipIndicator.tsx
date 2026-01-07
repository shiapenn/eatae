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
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onClick}
            className="fixed bottom-8 right-8 z-50 w-12 h-12 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded-sm transition-transform duration-200 hover:translate-x-[-2px] hover:translate-y-[-2px]"
            aria-label={t.hero.flipTooltip}
          >
            {/* Pure CSS page curl effect */}
            <div 
              className="absolute inset-0 rounded-tr-[5px]"
              style={{
                background: `
                  radial-gradient(circle at 100% 0%, transparent 12px, hsl(var(--background)) 13px),
                  linear-gradient(to bottom right, hsl(var(--muted-foreground) / 0.1) 50%, transparent 50%)
                `,
                boxShadow: '-2px -2px 4px rgba(0,0,0,0.05)',
              }}
            />
            {/* Inner curl highlight */}
            <div 
              className="absolute bottom-0 right-0 w-10 h-10"
              style={{
                background: `linear-gradient(
                  135deg, 
                  transparent 40%, 
                  hsl(var(--muted) / 0.5) 50%, 
                  hsl(var(--background)) 60%
                )`,
                borderTopLeftRadius: '100%',
              }}
            />
            {/* Subtle fold line */}
            <div 
              className="absolute bottom-[8px] right-[8px] w-7 h-px rotate-45 origin-center"
              style={{
                background: 'hsl(var(--muted-foreground) / 0.2)',
              }}
            />
          </button>
        </TooltipTrigger>
        <TooltipContent 
          side="top" 
          align="center"
          className="bg-card text-card-foreground border-border"
        >
          <p className="text-sm">{t.hero.flipTooltip}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
