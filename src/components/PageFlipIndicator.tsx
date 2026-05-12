import { createPortal } from "react-dom";
import { useLanguage } from "@/i18n/LanguageContext";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface PageFlipIndicatorProps {
  onClick: () => void;
}

/**
 * Portalled to document.body so it escapes both the BookFlipContainer's
 * overflow:hidden and the rotateY 3D containing block (which would otherwise
 * hijack position:fixed). The inner overflow-hidden wrapper has been removed
 * so the hover curl expansion is never clipped.
 */
export function PageFlipIndicator({ onClick }: PageFlipIndicatorProps) {
  const { t } = useLanguage();

  if (typeof document === "undefined") return null;

  return createPortal(
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onClick}
            className="fixed z-raised w-12 h-12 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded-tl-lg"
            style={{
              // Flush with the viewport corner (only safe-area inset clearance).
              bottom: "env(safe-area-inset-bottom, 0px)",
              right: "env(safe-area-inset-right, 0px)",
            }}
            aria-label={t.hero.flipTooltip}
          >
            {/* Paper curl effect — no overflow clipping now that we're portalled */}
            <div className="absolute inset-0">
              {/* Base corner */}
              <div
                className="absolute bottom-0 right-0 w-12 h-12 transition-all duration-300 ease-out group-hover:w-14 group-hover:h-14"
                style={{
                  background: `linear-gradient(
                    135deg,
                    transparent 50%,
                    hsl(var(--muted)) 50%,
                    hsl(var(--muted)) 60%,
                    hsl(var(--stone-light)) 60%
                  )`,
                  boxShadow: "-2px -2px 5px hsl(var(--overlay) / 0.10)",
                }}
              />
              {/* Curl shadow */}
              <div
                className="absolute bottom-0 right-0 w-10 h-10 transition-all duration-300 ease-out group-hover:w-12 group-hover:h-12"
                style={{
                  background: `linear-gradient(
                    135deg,
                    transparent 45%,
                    hsl(var(--overlay) / 0.05) 50%,
                    transparent 55%
                  )`,
                }}
              />
              {/* Subtle page line */}
              <div className="absolute bottom-[6px] right-[6px] w-8 h-px bg-stone/30 rotate-45 origin-center transition-all duration-300 group-hover:w-10" />
            </div>
          </button>
        </TooltipTrigger>
        <TooltipContent side="left" className="bg-card text-card-foreground border-border">
          <p className="text-sm">{t.hero.flipTooltip}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>,
    document.body,
  );
}
