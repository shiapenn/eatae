import { useState } from 'react';
import { Download, Share2, RefreshCw, Info, BookOpen, Loader2, Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GeneratedMenu, MenuInput, CURRENCIES, Dish } from '@/types/menu';
import { RecipeModal } from '@/components/RecipeModal';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface MenuOutputProps {
  menu: GeneratedMenu;
  input: MenuInput;
  onRegenerate: () => void;
}

export function MenuOutput({ menu, input, onRegenerate }: MenuOutputProps) {
  const [hoveredDish, setHoveredDish] = useState<number | null>(null);
  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  
  const currency = CURRENCIES.find(c => c.code === input.currency);
  const symbol = currency?.symbol || '$';

  const handleExportPDF = async () => {
    setIsExporting(true);
    
    try {
      // Create a printable version of the menu
      const printContent = generatePrintableHTML(menu, input, symbol);
      
      // Open print dialog
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(printContent);
        printWindow.document.close();
        printWindow.onload = () => {
          printWindow.print();
          printWindow.onafterprint = () => printWindow.close();
        };
      }
      
      toast.success('PDF export ready! Use print dialog to save as PDF.');
    } catch (error) {
      toast.error('Failed to export PDF. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    setIsSharing(true);
    
    try {
      const shareText = generateShareText(menu, input, symbol);
      
      if (navigator.share) {
        await navigator.share({
          title: `WeEat Menu: ${menu.carteBlanche.phrase}`,
          text: shareText,
          url: window.location.href,
        });
        toast.success('Menu shared successfully!');
      } else {
        // Fallback: copy to clipboard
        await navigator.clipboard.writeText(shareText);
        toast.success('Menu copied to clipboard!');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        // User didn't cancel, show error
        try {
          const shareText = generateShareText(menu, input, symbol);
          await navigator.clipboard.writeText(shareText);
          toast.success('Menu copied to clipboard!');
        } catch {
          toast.error('Failed to share menu. Please try again.');
        }
      }
    } finally {
      setIsSharing(false);
    }
  };

  const handleRegenerate = () => {
    setIsRegenerating(true);
    onRegenerate();
  };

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

                {/* View Recipe Button - Core Button */}
                {dish.recipe && (
                  <Button
                    variant="hero"
                    size="sm"
                    onClick={() => setSelectedDish(dish)}
                    className="mb-4"
                  >
                    <BookOpen className="w-4 h-4 mr-2" />
                    View Recipe
                  </Button>
                )}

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
          <Button 
            variant="gold" 
            size="lg" 
            className="w-full sm:w-auto"
            onClick={handleExportPDF}
            disabled={isExporting}
          >
            {isExporting ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-2" />
            )}
            Export PDF
          </Button>
          <Button 
            variant="minimal" 
            size="lg" 
            className="w-full sm:w-auto"
            onClick={handleShare}
            disabled={isSharing}
          >
            {isSharing ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Share2 className="w-4 h-4 mr-2" />
            )}
            Share Menu
          </Button>
          <Button 
            variant="minimal" 
            size="lg" 
            onClick={handleRegenerate} 
            className="w-full sm:w-auto"
            disabled={isRegenerating}
          >
            {isRegenerating ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4 mr-2" />
            )}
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

      {/* Recipe Modal */}
      {selectedDish && (
        <RecipeModal
          dish={selectedDish}
          onClose={() => setSelectedDish(null)}
        />
      )}
    </section>
  );
}

// Helper function to generate printable HTML
function generatePrintableHTML(menu: GeneratedMenu, input: MenuInput, symbol: string): string {
  const dishesHTML = menu.dishes.map((dish, i) => `
    <div style="margin-bottom: 32px; page-break-inside: avoid;">
      <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px;">
        <div>
          <h3 style="font-size: 20px; font-family: Georgia, serif; margin: 0;">${dish.name}</h3>
          ${dish.nameCn ? `<p style="font-size: 16px; color: #666; margin: 4px 0 0 0;">${dish.nameCn}</p>` : ''}
        </div>
        <span style="font-size: 18px; font-family: Georgia, serif; color: #B8860B;">${symbol}${dish.cost}</span>
      </div>
      <p style="color: #666; line-height: 1.6; margin: 0;">${dish.intro}</p>
    </div>
  `).join('');

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>WeEat Menu - ${menu.carteBlanche.phrase}</title>
      <style>
        @media print {
          body { margin: 0; padding: 40px; }
          @page { margin: 1cm; }
        }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          max-width: 800px;
          margin: 0 auto;
          padding: 40px;
          color: #1a1a1a;
          background: #fff;
        }
      </style>
    </head>
    <body>
      <div style="text-align: center; margin-bottom: 48px;">
        <p style="color: #B8860B; font-size: 12px; letter-spacing: 3px; text-transform: uppercase; margin-bottom: 16px;">Carte Blanche</p>
        <h1 style="font-size: 36px; font-family: Georgia, serif; margin: 0 0 8px 0;">${menu.carteBlanche.phrase}</h1>
        ${menu.carteBlanche.phraseCn ? `<p style="font-size: 24px; font-family: Georgia, serif; color: #666; margin: 0 0 8px 0;">${menu.carteBlanche.phraseCn}</p>` : ''}
        <p style="font-size: 24px; margin: 0;">${menu.carteBlanche.symbol}</p>
      </div>

      <div style="text-align: center; border-top: 1px solid #e0e0e0; border-bottom: 1px solid #e0e0e0; padding: 32px 0; margin-bottom: 48px;">
        ${menu.manifesto.map(line => `<p style="font-size: 16px; font-family: Georgia, serif; font-style: italic; color: #444; margin: 8px 0;">${line}</p>`).join('')}
      </div>

      ${dishesHTML}

      <div style="border-top: 1px solid #e0e0e0; padding-top: 24px; margin-top: 32px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px;">
          <span style="font-size: 16px; color: #666;">Total per person</span>
          <span style="font-size: 28px; font-family: Georgia, serif;">${symbol}${menu.totalCost}</span>
        </div>
        ${menu.chefsNotes ? `
          <div style="background: #f5f5f5; padding: 20px; border-radius: 8px;">
            <h4 style="font-size: 12px; color: #B8860B; text-transform: uppercase; letter-spacing: 1px; margin: 0 0 12px 0;">Chef's Notes</h4>
            <p style="font-size: 14px; color: #666; line-height: 1.6; margin: 0;">${menu.chefsNotes}</p>
          </div>
        ` : ''}
      </div>

      <footer style="text-align: center; margin-top: 48px; padding-top: 24px; border-top: 1px solid #e0e0e0;">
        <p style="font-size: 11px; color: #999;">Generated by WeEat • ${input.location} • ${new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
      </footer>
    </body>
    </html>
  `;
}

// Helper function to generate share text
function generateShareText(menu: GeneratedMenu, input: MenuInput, symbol: string): string {
  const dishes = menu.dishes.map((d, i) => `${i + 1}. ${d.name} - ${symbol}${d.cost}`).join('\n');
  
  return `🍽️ ${menu.carteBlanche.phrase} ${menu.carteBlanche.symbol}

${menu.manifesto.join('\n')}

Menu:
${dishes}

Total: ${symbol}${menu.totalCost} per person

📍 ${input.location}
📅 ${new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}

Generated by WeEat`;
}
