import { useState, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, RefreshCw, Info, BookOpen, Loader2, Save, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GeneratedMenu, MenuInput, CURRENCIES, Dish } from '@/types/menu';
import { RecipeModal } from '@/components/RecipeModal';
import { ShareMenuPopover } from '@/components/ShareMenuPopover';
import { AuthModal } from '@/components/AuthModal';
import { ExportPdfDialog } from '@/components/ExportPdfDialog';
import { FakeDoorModal } from '@/components/FakeDoorModal';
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
  const [showFakeDoorModal, setShowFakeDoorModal] = useState(false);
  const [fakeDoorFeature, setFakeDoorFeature] = useState<'recipe' | 'pdf'>('recipe');
  const pendingSaveRef = useRef(false);
  
  // Generate a stable session-based menu ID for tracking interest before save
  const sessionMenuId = useMemo(() => crypto.randomUUID(), []);

  const currency = CURRENCIES.find(c => c.code === input.currency);
  const symbol = currency?.symbol || '$';

  // Check if using Chinese language
  const isChinese = input.language === 'cn' || input.language === 'bilingual';
  const fontClass = isChinese ? 'font-serif-cn' : 'font-serif';

  const handleExportPDF = () => {
    // Show Fake Door modal for unauthenticated users
    if (!user) {
      setFakeDoorFeature('pdf');
      setShowFakeDoorModal(true);
      return;
    }
    setShowExportDialog(true);
  };

  const handleRegenerate = () => {
    setIsRegenerating(true);
    onRegenerate();
  };

  const handleSaveMenu = async () => {
    if (!user) {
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
    // Show Fake Door modal for unauthenticated users
    if (!user) {
      setPendingRecipeDish(dish);
      setFakeDoorFeature('recipe');
      setShowFakeDoorModal(true);
      return;
    }
    setSelectedDish(dish);
  };

  const handleFakeDoorSaveInstead = () => {
    // Close Fake Door modal and trigger save flow
    setShowFakeDoorModal(false);
    handleSaveMenu();
  };

  return (
    <section className="min-h-screen py-12 sm:py-20 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        {/* Carte Blanche Header */}
        <header className="text-center mb-10 sm:mb-16 opacity-0 animate-fade-up">
          <div className="inline-block mb-3 sm:mb-4">
            <span className="text-gold text-xs sm:text-sm tracking-[0.2em] sm:tracking-[0.3em] uppercase">Carte Blanche</span>
          </div>
          <h1 className={cn("text-3xl sm:text-4xl md:text-5xl lg:text-6xl text-charcoal mb-2 sm:mb-3 px-2", fontClass)}>
            {input.language === 'cn' ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
          </h1>
          {input.language === 'bilingual' && menu.carteBlanche.phraseCn && (
            <p className={cn("text-xl sm:text-2xl text-stone mb-2 sm:mb-3", fontClass)}>{menu.carteBlanche.phraseCn}</p>
          )}
          <p className="text-gold text-base sm:text-lg">{menu.carteBlanche.symbol}</p>
        </header>

        {/* Manifesto */}
        <div className="text-center mb-12 sm:mb-20 opacity-0 animate-fade-up stagger-1">
          <div className="border-t border-b border-stone/20 py-8 sm:py-12 px-4 sm:px-8">
            {menu.manifesto.map((line, i) => (
              <p
                key={i}
                className={cn("text-base sm:text-lg md:text-xl text-charcoal/80 italic leading-relaxed mb-2 last:mb-0", fontClass)}
              >
                {line}
              </p>
            ))}
          </div>
        </div>

        {/* Dishes */}
        <div className="space-y-8 sm:space-y-12 mb-12 sm:mb-20">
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
              {/* Dish number - hidden on mobile */}
              <div className={cn("absolute -left-4 md:-left-12 top-0 text-5xl sm:text-6xl text-stone-light/50 hidden sm:block", fontClass)}>
                {String(index + 1).padStart(2, '0')}
              </div>

              <div className="pl-0 sm:pl-8 md:pl-0">
                {/* Mobile dish number */}
                <span className={cn("text-stone-light/50 text-sm mb-1 block sm:hidden", fontClass)}>
                  {String(index + 1).padStart(2, '0')}
                </span>
                
                {/* Name & Price */}
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between mb-2 sm:mb-3 gap-1 sm:gap-4">
                  <div className="flex-1 min-w-0">
                    <h3
                      className={cn(
                        "text-xl sm:text-2xl md:text-3xl text-charcoal group-hover:text-gold transition-colors",
                        fontClass,
                        input.language === 'cn' && "sm:whitespace-nowrap sm:overflow-hidden sm:text-ellipsis"
                      )}
                    >
                      {input.language === 'cn' && dish.nameCn ? dish.nameCn : dish.name}
                    </h3>
                    {input.language === 'bilingual' && dish.nameCn && (
                      <p className={cn("text-base sm:text-lg text-stone mt-1", fontClass)}>{dish.nameCn}</p>
                    )}
                  </div>
                  <span className={cn("text-lg sm:text-xl text-gold flex-shrink-0", fontClass)}>
                    {symbol}{dish.cost}
                  </span>
                </div>

                {/* Intro */}
                <p className="text-sm sm:text-base text-muted-foreground leading-relaxed mb-3 sm:mb-4">{dish.intro}</p>

                {/* View Recipe Button */}
                {dish.recipe && (
                  <Button variant="hero" size="sm" onClick={() => handleViewRecipe(dish)} className="mb-3 sm:mb-4 w-full sm:w-auto gap-2">
                    <BookOpen className="w-4 h-4" />
                    Full Recipe
                    {!user && (
                      <span className="text-xs opacity-80">(Early Access)</span>
                    )}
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
        <div className="border-t border-stone/20 pt-8 sm:pt-12 opacity-0 animate-fade-up stagger-5">
          <div className="flex items-center justify-between mb-8 sm:mb-12">
            <span className="text-base sm:text-lg text-stone">Total per person</span>
            <span className={cn("text-2xl sm:text-3xl text-charcoal", fontClass)}>
              {symbol}{menu.totalCost}
            </span>
          </div>

          {menu.chefsNotes && (
            <div className="bg-card rounded-lg p-5 sm:p-8 mb-8 sm:mb-12">
              <div className="flex items-center gap-2 mb-3 sm:mb-4">
                <Info className="w-4 h-4 text-gold" />
                <h4 className="text-xs sm:text-sm font-medium text-gold uppercase tracking-wider">Chef's Notes</h4>
              </div>
              <div className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                {menu.chefsNotes}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="space-y-3 sm:space-y-4 pt-6 sm:pt-8">
          <div className="flex flex-col gap-3">
            <Button variant="hero" size="lg" className="w-full" onClick={handleSaveMenu} disabled={isSaving}>
              {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Save Menu
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full border-stone/20 hover:border-gold font-serif gap-2"
              onClick={handleExportPDF}
            >
              <Download className="w-4 h-4" />
              Export PDF
              {!user && (
                <span className="text-xs opacity-70">(Early Access)</span>
              )}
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

        <footer className="text-center mt-12 sm:mt-20 pt-8 sm:pt-12 border-t border-stone/10">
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
        }}
        onAuthenticated={() => {
          if (pendingRecipeDish) {
            setSelectedDish(pendingRecipeDish);
            setPendingRecipeDish(null);
            return;
          }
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

      <FakeDoorModal
        open={showFakeDoorModal}
        onOpenChange={setShowFakeDoorModal}
        feature={fakeDoorFeature}
        sourceMenuId={sessionMenuId}
        onSaveInstead={handleFakeDoorSaveInstead}
      />
    </section>
  );
}