import { useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/i18n/LanguageContext';
import { PageTurnIndicator } from '@/components/PageTurnIndicator';
import { ManifestoModal } from '@/components/ManifestoModal';

interface HeroProps {
  onStart: () => void;
}

export function Hero({ onStart }: HeroProps) {
  const { t } = useLanguage();
  const [showManifesto, setShowManifesto] = useState(false);

  return (
    <>
      <section className="h-[calc(100vh-4rem)] min-h-[500px] flex flex-col items-center justify-center px-4 sm:px-6 relative overflow-hidden">
        {/* Subtle background pattern */}
        <div className="absolute inset-0 opacity-[0.02]" style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23000000' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
        }} />
        
        <div className="w-full max-w-3xl mx-auto text-center relative z-10">
          {/* Logo */}
          <div className="mb-6 sm:mb-10 opacity-0 animate-fade-up">
            <h1 className="text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-serif tracking-tight text-charcoal">
              WhatEat
            </h1>
            <div className="w-12 sm:w-16 h-px bg-gold mx-auto mt-3 sm:mt-4" />
          </div>

          {/* Tagline - Updated text */}
          <p className="text-base sm:text-lg md:text-xl text-muted-foreground font-light leading-relaxed mb-2 sm:mb-3 opacity-0 animate-fade-up stagger-1 px-2">
            Fine Dining, Anywhere You Are
          </p>
          
          {/* Description - Updated text */}
          <p className="text-sm md:text-base text-stone max-w-xl mx-auto leading-relaxed mb-6 sm:mb-10 opacity-0 animate-fade-up stagger-2 px-2">
            Tailored menus and fusion recipes built for your location, your time, and the people at your table.
          </p>

          {/* CTA - Updated text */}
          <div className="opacity-0 animate-fade-up stagger-3 px-2">
            <Button 
              variant="hero" 
              size="xl"
              onClick={onStart}
              className="group w-full sm:w-auto"
            >
              <span className="text-sm sm:text-base">Craft a Seasonal Fusion Menu</span>
              <ArrowDown className="ml-2 h-4 w-4 transition-transform group-hover:translate-y-0.5" />
            </Button>
          </div>

          {/* Trust indicators */}
          <div className="mt-10 sm:mt-14 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-8 text-xs text-stone opacity-0 animate-fade-up stagger-4">
            <span className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-gold" />
              {t.hero.trust1}
            </span>
            <span className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-gold" />
              {t.hero.trust2}
            </span>
            <span className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-gold" />
              {t.hero.trust3}
            </span>
          </div>
        </div>

        {/* Page turn indicator */}
        <PageTurnIndicator onClick={() => setShowManifesto(true)} />
      </section>

      {/* Manifesto modal */}
      <ManifestoModal isOpen={showManifesto} onClose={() => setShowManifesto(false)} />
    </>
  );
}