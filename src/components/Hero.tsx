import { ArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/i18n/LanguageContext';

interface HeroProps {
  onStart: () => void;
}

export function Hero({ onStart }: HeroProps) {
  const { t } = useLanguage();

  return (
    <section className="flex flex-col items-center justify-center px-4 sm:px-6 relative overflow-hidden" style={{ height: '100dvh' }}>
      {/* Subtle background pattern */}
      <div className="absolute inset-0 opacity-[0.02]" style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23000000' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
      }} />
      
      <div className="w-full max-w-3xl mx-auto text-center relative z-10 flex flex-col items-center justify-center min-h-0 flex-shrink">
        {/* Logo */}
        <div className="mb-4 xs:mb-6 sm:mb-10 opacity-0 animate-fade-up">
          <h1 className="text-4xl xs:text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-serif tracking-tight text-charcoal">
            WhatEat
          </h1>
          <div className="w-10 sm:w-16 h-px bg-gold mx-auto mt-2 sm:mt-4" />
        </div>

        {/* Tagline */}
        <p className="text-sm xs:text-base sm:text-lg md:text-xl text-muted-foreground font-light leading-relaxed mb-2 xs:mb-3 sm:mb-4 opacity-0 animate-fade-up stagger-1 px-2">
          {t.hero.tagline}
        </p>
        
        <p className="text-xs xs:text-sm md:text-base text-stone max-w-xl mx-auto leading-relaxed mb-4 xs:mb-6 sm:mb-10 opacity-0 animate-fade-up stagger-2 px-2">
          {t.hero.description}
        </p>

        {/* CTA */}
        <div className="opacity-0 animate-fade-up stagger-3 px-2">
          <Button 
            variant="hero" 
            size="xl"
            onClick={onStart}
            className="group w-full sm:w-auto"
          >
            <span className="text-xs xs:text-sm sm:text-base">{t.hero.cta}</span>
            <ArrowDown className="ml-2 h-3 w-3 xs:h-4 xs:w-4 transition-transform group-hover:translate-y-0.5" />
          </Button>
        </div>

        {/* Trust indicators */}
        <div className="mt-6 xs:mt-8 sm:mt-12 flex flex-col xs:flex-row items-center justify-center gap-2 xs:gap-4 sm:gap-8 text-[10px] xs:text-xs text-stone opacity-0 animate-fade-up stagger-4">
          <span className="flex items-center gap-1.5 xs:gap-2">
            <span className="w-1 h-1 xs:w-1.5 xs:h-1.5 rounded-full bg-gold" />
            {t.hero.trust1}
          </span>
          <span className="flex items-center gap-1.5 xs:gap-2">
            <span className="w-1 h-1 xs:w-1.5 xs:h-1.5 rounded-full bg-gold" />
            {t.hero.trust2}
          </span>
          <span className="flex items-center gap-1.5 xs:gap-2">
            <span className="w-1 h-1 xs:w-1.5 xs:h-1.5 rounded-full bg-gold" />
            {t.hero.trust3}
          </span>
        </div>
      </div>
    </section>
  );
}