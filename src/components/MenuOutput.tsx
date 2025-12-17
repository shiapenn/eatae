import { useState } from 'react';
import { Download, Share2, RefreshCw, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GeneratedMenu, MenuInput, CURRENCIES } from '@/types/menu';
import { cn } from '@/lib/utils';

interface MenuOutputProps {
  menu: GeneratedMenu;
  input: MenuInput;
  onRegenerate: () => void;
}

export function MenuOutput({ menu, input, onRegenerate }: MenuOutputProps) {
  const [hoveredDish, setHoveredDish] = useState<number | null>(null);
  const currency = CURRENCIES.find(c => c.code === input.currency);
  const symbol = currency?.symbol || '$';

  return (
    <section className="min-h-screen py-20 px-6">
      <div className="max-w-4xl mx-auto">
        {/* Carte Blanche Header */}
        <header className="text-center mb-16 opacity-0 animate-fade-up">
          <div className="inline-block mb-4">
            <span className="text-gold text-sm tracking-[0.3em] uppercase">Carte Blanche</span>
          </div>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-serif text-charcoal mb-3">
            {input.language === 'cn' ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
          </h1>
          {input.language === 'bilingual' && menu.carteBlanche.phraseCn && (
            <p className="text-2xl font-serif text-stone mb-3">{menu.carteBlanche.phraseCn}</p>
          )}
          <p className="text-gold text-lg">{menu.carteBlanche.symbol}</p>
        </header>

        {/* Manifesto */}
        <div className="text-center mb-20 opacity-0 animate-fade-up stagger-1">
          <div className="border-t border-b border-stone/20 py-12 px-8">
            {menu.manifesto.map((line, i) => (
              <p 
                key={i} 
                className="text-lg md:text-xl text-charcoal/80 font-serif italic leading-relaxed mb-2 last:mb-0"
              >
                {line}
              </p>
            ))}
          </div>
        </div>

        {/* Dishes */}
        <div className="space-y-12 mb-20">
          {menu.dishes.map((dish, index) => (
            <article
              key={index}
              className={cn(
                "group relative opacity-0 animate-fade-up",
                `stagger-${index + 2}`
              )}
              onMouseEnter={() => setHoveredDish(index)}
              onMouseLeave={() => setHoveredDish(null)}
            >
              {/* Dish number */}
              <div className="absolute -left-4 md:-left-12 top-0 text-6xl font-serif text-stone-light/50">
                {String(index + 1).padStart(2, '0')}
              </div>

              <div className="pl-8 md:pl-0">
                {/* Name & Price */}
                <div className="flex items-baseline justify-between mb-3">
                  <div>
                    <h3 className="text-2xl md:text-3xl font-serif text-charcoal group-hover:text-gold transition-colors">
                      {dish.name}
                    </h3>
                    {input.language !== 'en' && dish.nameCn && (
                      <p className="text-lg font-serif text-stone mt-1">{dish.nameCn}</p>
                    )}
                  </div>
                  <span className="text-xl font-serif text-gold">
                    {symbol}{dish.cost}
                  </span>
                </div>

                {/* Intro */}
                <p className="text-muted-foreground leading-relaxed mb-4">
                  {dish.intro}
                </p>

                {/* Hover details */}
                <div className={cn(
                  "overflow-hidden transition-all duration-300",
                  hoveredDish === index ? "max-h-32 opacity-100" : "max-h-0 opacity-0"
                )}>
                  <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-stone border-t border-stone/10 pt-4 mt-4">
                    {dish.harvestCoords && (
                      <span className="flex items-center gap-1">
                        <span className="text-gold">◉</span> {dish.harvestCoords}
                      </span>
                    )}
                    {dish.harvestTime && (
                      <span className="flex items-center gap-1">
                        <span className="text-gold">◉</span> {dish.harvestTime}
                      </span>
                    )}
                    {dish.flavorMolecule && (
                      <span className="flex items-center gap-1">
                        <span className="text-gold">◉</span> {dish.flavorMolecule}
                      </span>
                    )}
                    {dish.unitCost && (
                      <span className="flex items-center gap-1">
                        <span className="text-gold">◉</span> {dish.unitCost}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Total & Chef's Notes */}
        <div className="border-t border-stone/20 pt-12 opacity-0 animate-fade-up stagger-5">
          <div className="flex items-center justify-between mb-12">
            <span className="text-lg text-stone">Total per person</span>
            <span className="text-3xl font-serif text-charcoal">
              {symbol}{menu.totalCost}
            </span>
          </div>

          {menu.chefsNotes && (
            <div className="bg-card rounded-lg p-8 mb-12">
              <div className="flex items-center gap-2 mb-4">
                <Info className="w-4 h-4 text-gold" />
                <h4 className="text-sm font-medium text-gold uppercase tracking-wider">Chef's Notes</h4>
              </div>
              <div className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                {menu.chefsNotes}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-8">
          <Button variant="hero" size="lg" className="w-full sm:w-auto">
            <Download className="w-4 h-4 mr-2" />
            Export PDF
          </Button>
          <Button variant="gold" size="lg" className="w-full sm:w-auto">
            <Share2 className="w-4 h-4 mr-2" />
            Share Menu
          </Button>
          <Button variant="minimal" size="lg" onClick={onRegenerate} className="w-full sm:w-auto">
            <RefreshCw className="w-4 h-4 mr-2" />
            Regenerate
          </Button>
        </div>

        {/* Footer */}
        <footer className="text-center mt-20 pt-12 border-t border-stone/10">
          <p className="text-xs text-stone">
            Generated by WeEat • {input.location} • {new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </footer>
      </div>
    </section>
  );
}
