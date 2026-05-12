import { ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { MouseGlow } from "@/components/MouseGlow";

interface HeroProps {
  onStart: () => void;
}

export function Hero({ onStart }: HeroProps) {
  const { t } = useLanguage();

  return (
    <section
      className="flex flex-col items-center justify-center px-4 sm:px-6 relative overflow-hidden"
      // Fills BookFlipContainer's constrained height (100dvh - header).
      style={{ height: "100%" }}
    >
      {/* Mouse-reactive spotlight — replaces static SVG starburst */}
      <MouseGlow />

      <div className="w-full max-w-3xl mx-auto text-center relative z-10 flex flex-col items-center justify-center min-h-0 flex-shrink">
        {/* Logo */}
        <div className="mb-4 sm:mb-10 opacity-0 animate-fade-up">
          <h1 className="text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-serif tracking-tight text-charcoal">
            Eatae
          </h1>
          <div className="w-10 sm:w-16 h-px bg-gold mx-auto mt-2 sm:mt-4" />
        </div>

        {/* Tagline */}
        <p className="text-sm sm:text-lg md:text-xl text-muted-foreground font-light leading-relaxed mb-2 sm:mb-4 opacity-0 animate-fade-up stagger-1 px-2">
          {t.hero.tagline}
        </p>

        <p className="text-xs sm:text-base text-stone max-w-xl mx-auto leading-relaxed mb-4 sm:mb-10 opacity-0 animate-fade-up stagger-2 px-2">
          {t.hero.description}
        </p>

        {/* CTA */}
        <div className="opacity-0 animate-fade-up stagger-3 px-2">
          <Button variant="hero" size="xl" onClick={onStart} className="group w-full sm:w-auto">
            <span className="text-xs sm:text-base">{t.hero.cta}</span>
            <ArrowDown className="ml-2 h-3 w-3 sm:h-4 sm:w-4 transition-transform group-hover:translate-y-0.5" />
          </Button>
        </div>

        {/*
          Trust Indicators
          - Mobile (<640px): flex-col, gap-3
          - Tablet (≥640px): flex-row, gap-6
          - Desktop (≥1024px): flex-row, gap-10
          - Font: text-xs (12px) min → sm:text-sm (14px) on tablet/desktop.
        */}
        <div className="mt-6 sm:mt-10 lg:mt-12 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-6 lg:gap-10 text-xs sm:text-sm text-stone opacity-0 animate-fade-up stagger-4">
          <span className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-gold flex-shrink-0" />
            {t.hero.trust1}
          </span>
          <span className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-gold flex-shrink-0" />
            {t.hero.trust2}
          </span>
          <span className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-gold flex-shrink-0" />
            {t.hero.trust3}
          </span>
        </div>
      </div>
    </section>
  );
}
