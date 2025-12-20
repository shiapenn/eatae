import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, RefreshCw, Info, BookOpen, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GeneratedMenu, MenuInput, CURRENCIES, Dish } from '@/types/menu';
import { RecipeModal } from '@/components/RecipeModal';
import { ShareMenuPopover } from '@/components/ShareMenuPopover';
import { AuthModal } from '@/components/AuthModal';
import { ExportPdfDialog } from '@/components/ExportPdfDialog';
import { cn } from '@/lib/utils';
import { clearPendingMenuSave, setPendingMenuSave } from '@/lib/pendingMenuSave';
import { toast } from 'sonner';
import { User } from '@supabase/supabase-js';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { supabase } from '@/integrations/supabase/client';

interface MenuOutputProps {
  menu: GeneratedMenu;
  input: MenuInput;
  onRegenerate: () => void;
  user: User | null;
}

export function MenuOutput({ menu, input, onRegenerate, user }: MenuOutputProps) {
  const navigate = useNavigate();
  const [hoveredDish, setHoveredDish] = useState<number | null>(null);
  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [pendingRecipeDish, setPendingRecipeDish] = useState<Dish | null>(null);
  const pendingSaveRef = useRef(false);

  const currency = CURRENCIES.find(c => c.code === input.currency);
  const symbol = currency?.symbol || '$';

  // Check if using Chinese language
  const isChinese = input.language === 'cn' || input.language === 'bilingual';
  const fontClass = isChinese ? 'font-serif-cn' : 'font-serif';

  const handleExportPDF = () => {
    setShowExportDialog(true);
  };

  const handleRegenerate = () => {
    setIsRegenerating(true);
    onRegenerate();
  };

  const handleSaveMenu = async () => {
    if (!user) {
      // Store pending state, show auth modal. After auth, user stays on page and clicks Save again.
      setPendingMenuSave({ menu, input, createdAt: Date.now() });
      setShowAuthModal(true);
      return;
    }

    await performSave(user.id);
  };

  const performSave = async (userId: string) => {

    setIsSaving(true);
    try {
      const { error } = await supabase
        .from('saved_menus')
        .insert({
          user_id: userId,
          menu_name: menu.carteBlanche.phrase,
          carte_blanche_phrase: menu.carteBlanche.phrase,
          carte_blanche_symbol: menu.carteBlanche.symbol,
          dining_date: input.date,
          diners: input.persons,
          location: input.location,
          budget: input.budget,
          currency: input.currency,
          menu_data: menu as any,
          input_data: input as any,
        } as any);

      if (error) throw error;

      clearPendingMenuSave();
      toast.success('Menu saved! View it in your Menu library.', {
        action: {
          label: 'View Menu',
          onClick: () => navigate('/menu-library'),
        },
      });
    } catch (error) {
      console.error('Error saving menu:', error);
      toast.error('Failed to save menu');
    } finally {
      setIsSaving(false);
    }
  };

  const handleViewRecipe = (dish: Dish) => {
    if (!user) {
      setPendingRecipeDish(dish);
      setShowAuthModal(true);
      return;
    }
    setSelectedDish(dish);
  };

  return (
    <section className="min-h-screen py-20 px-6">
      <div className="max-w-4xl mx-auto">
        {/* Carte Blanche Header */}
        <header className="text-center mb-16 opacity-0 animate-fade-up">
          <div className="inline-block mb-4">
            <span className="text-gold text-sm tracking-[0.3em] uppercase">Carte Blanche</span>
          </div>
          <h1 className={cn("text-4xl md:text-5xl lg:text-6xl text-charcoal mb-3", fontClass)}>
            {input.language === 'cn' ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
          </h1>
          {input.language === 'bilingual' && menu.carteBlanche.phraseCn && (
            <p className={cn("text-2xl text-stone mb-3", fontClass)}>{menu.carteBlanche.phraseCn}</p>
          )}
          <p className="text-gold text-lg">{menu.carteBlanche.symbol}</p>
        </header>

        {/* Manifesto */}
        <div className="text-center mb-20 opacity-0 animate-fade-up stagger-1">
          <div className="border-t border-b border-stone/20 py-12 px-8">
            {menu.manifesto.map((line, i) => (
              <p
                key={i}
                className={cn("text-lg md:text-xl text-charcoal/80 italic leading-relaxed mb-2 last:mb-0", fontClass)}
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
              <div className={cn("absolute -left-4 md:-left-12 top-0 text-6xl text-stone-light/50", fontClass)}>
                {String(index + 1).padStart(2, '0')}
              </div>

              <div className="pl-8 md:pl-0">
                {/* Name & Price - Single line layout */}
                <div className="flex items-baseline justify-between mb-3 gap-4">
                  <div className="flex-1 min-w-0">
                    <h3
                      className={cn(
                        "text-2xl md:text-3xl text-charcoal group-hover:text-gold transition-colors",
                        fontClass,
                        input.language === 'cn' && "whitespace-nowrap overflow-hidden text-ellipsis"
                      )}
                    >
                      {input.language === 'cn' && dish.nameCn ? dish.nameCn : dish.name}
                    </h3>
                    {input.language === 'bilingual' && dish.nameCn && (
                      <p className={cn("text-lg text-stone mt-1", fontClass)}>{dish.nameCn}</p>
                    )}
                  </div>
                  <span className={cn("text-xl text-gold flex-shrink-0", fontClass)}>
                    {symbol}{dish.cost}
                  </span>
                </div>

                {/* Intro */}
                <p className="text-muted-foreground leading-relaxed mb-4">{dish.intro}</p>

                {/* View Recipe Button - Core Button */}
                {dish.recipe && (
                  <Button variant="hero" size="sm" onClick={() => handleViewRecipe(dish)} className="mb-4">
                    <BookOpen className="w-4 h-4 mr-2" />
                    View Recipe
                  </Button>
                )}

                {/* Hover details */}
                <div
                  className={cn(
                    "overflow-hidden transition-all duration-300",
                    hoveredDish === index ? "max-h-40 opacity-100" : "max-h-0 opacity-0"
                  )}
                >
                  <div className="flex flex-col gap-2 text-xs text-stone border-t border-stone/10 pt-4 mt-4">
                    {dish.harvestCoords && (
                      <span className="flex items-start gap-2">
                        <span className="text-gold flex-shrink-0">◉</span>
                        <span>{dish.harvestCoords}</span>
                      </span>
                    )}
                    {dish.harvestTime && (
                      <span className="flex items-start gap-2">
                        <span className="text-gold flex-shrink-0">◉</span>
                        <span>{dish.harvestTime}</span>
                      </span>
                    )}
                    {dish.flavorMolecule && (
                      <span className="flex items-start gap-2">
                        <span className="text-gold flex-shrink-0">◉</span>
                        <span>{dish.flavorMolecule}</span>
                      </span>
                    )}
                    {dish.unitCost && (
                      <span className="flex items-start gap-2">
                        <span className="text-gold flex-shrink-0">◉</span>
                        <span>{dish.unitCost}</span>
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
            <span className={cn("text-3xl text-charcoal", fontClass)}>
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
        <div className="space-y-4 pt-8">
          <div className="flex flex-col gap-3">
            <Button variant="hero" size="lg" className="w-full" onClick={handleSaveMenu} disabled={isSaving}>
              {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Save Menu
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full border-stone/20 hover:border-gold font-serif"
              onClick={handleExportPDF}
            >
              <Download className="w-4 h-4 mr-2" />
              Export PDF
            </Button>
          </div>

          <div className="flex items-center justify-center gap-2">
            <ShareMenuPopover menu={menu} input={input} />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="w-10 h-10 text-stone hover:text-gold hover:bg-gold/5"
                  onClick={handleRegenerate}
                  disabled={isRegenerating}
                >
                  {isRegenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <RefreshCw className="w-5 h-5" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Regenerate with same inputs</p>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        <footer className="text-center mt-20 pt-12 border-t border-stone/10">
          <p className="text-xs text-stone">
            Generated by WhatEat • {input.location} •{' '}
            {new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </footer>
      </div>

      {selectedDish && <RecipeModal dish={selectedDish} onClose={() => setSelectedDish(null)} />}

      <AuthModal
        open={showAuthModal}
        onOpenChange={(open) => {
          setShowAuthModal(open);
          // Don't clear pending menu - user stays on page and can click Save again
        }}
        onAuthenticated={() => {
          // Recipe flow: show recipe after auth
          if (pendingRecipeDish) {
            setSelectedDish(pendingRecipeDish);
            setPendingRecipeDish(null);
            return;
          }
          // Save flow: user stays on Detail page, they click Save Menu again
          // Just close the modal - menu is still visible
          toast.success('Signed in! Click "Save Menu" again to save.');
        }}
      />

      <ExportPdfDialog
        open={showExportDialog}
        onOpenChange={setShowExportDialog}
        menu={menu}
        input={input}
        currencySymbol={symbol}
      />
    </section>
  );
}

// Helper function to generate share text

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

Generated by WhatEat`;
}