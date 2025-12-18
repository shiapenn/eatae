import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, RefreshCw, Info, BookOpen, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GeneratedMenu, MenuInput, CURRENCIES, Dish } from '@/types/menu';
import { RecipeModal } from '@/components/RecipeModal';
import { ShareMenuPopover } from '@/components/ShareMenuPopover';
import { AuthModal } from '@/components/AuthModal';
import { cn } from '@/lib/utils';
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
  const [isExporting, setIsExporting] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingRecipeDish, setPendingRecipeDish] = useState<Dish | null>(null);
  const pendingSaveRef = useRef(false);
  
  const currency = CURRENCIES.find(c => c.code === input.currency);
  const symbol = currency?.symbol || '$';
  
  // Check if using Chinese language
  const isChinese = input.language === 'cn' || input.language === 'bilingual';
  const fontClass = isChinese ? 'font-serif-cn' : 'font-serif';

  const handleExportPDF = async () => {
    setIsExporting(true);
    
    try {
      const printContent = generatePrintableHTML(menu, input, symbol);
      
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

  const handleRegenerate = () => {
    setIsRegenerating(true);
    onRegenerate();
  };

  const handleSaveMenu = async () => {
    if (!user) {
      pendingSaveRef.current = true;
      setShowAuthModal(true);
      return;
    }

    setIsSaving(true);
    try {
      const { error } = await supabase
        .from('saved_menus')
        .insert({
          user_id: user.id,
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
                    <h3 className={cn(
                      "text-2xl md:text-3xl text-charcoal group-hover:text-gold transition-colors",
                      fontClass,
                      input.language === 'cn' && "whitespace-nowrap overflow-hidden text-ellipsis"
                    )}>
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
                <p className="text-muted-foreground leading-relaxed mb-4">
                  {dish.intro}
                </p>

                {/* View Recipe Button - Core Button */}
                {dish.recipe && (
                  <Button
                    variant="hero"
                    size="sm"
                    onClick={() => handleViewRecipe(dish)}
                    className="mb-4"
                  >
                    <BookOpen className="w-4 h-4 mr-2" />
                    View Recipe
                  </Button>
                )}

                {/* Hover details */}
                <div className={cn(
                  "overflow-hidden transition-all duration-300",
                  hoveredDish === index ? "max-h-40 opacity-100" : "max-h-0 opacity-0"
                )}>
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
          {/* Primary Actions - Full Width */}
          <div className="flex flex-col gap-3">
            <Button 
              variant="hero" 
              size="lg" 
              className="w-full"
              onClick={handleSaveMenu}
              disabled={isSaving}
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Save className="w-4 h-4 mr-2" />
              )}
              Save Menu
            </Button>
            <Button 
              variant="outline" 
              size="lg" 
              className="w-full border-stone/20 hover:border-gold"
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
          </div>
          
          {/* Tertiary Actions - Icon Buttons */}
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
                  {isRegenerating ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-5 h-5" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Regenerate with same inputs</p>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Footer */}
        <footer className="text-center mt-20 pt-12 border-t border-stone/10">
          <p className="text-xs text-stone">
            Generated by WhatEat • {input.location} • {new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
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

      {/* Auth Modal for unauthenticated users */}
      <AuthModal
        open={showAuthModal}
        onOpenChange={(open) => {
          setShowAuthModal(open);
          if (!open) {
            // Reset pending states when modal closes without auth
            pendingSaveRef.current = false;
          }
        }}
        onAuthenticated={async (authenticatedUser) => {
          // Handle pending recipe view
          if (pendingRecipeDish) {
            setSelectedDish(pendingRecipeDish);
            setPendingRecipeDish(null);
            return;
          }
          
          // Handle pending save
          if (pendingSaveRef.current) {
            pendingSaveRef.current = false;
            setIsSaving(true);
            try {
              const { error } = await supabase
                .from('saved_menus')
                .insert({
                  user_id: authenticatedUser.id,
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
          }
        }}
      />
    </section>
  );
}

// Helper function to generate printable HTML for A4 PDF
function generatePrintableHTML(menu: GeneratedMenu, input: MenuInput, symbol: string): string {
  const isChinese = input.language === 'cn' || input.language === 'bilingual';
  const fontFamily = isChinese 
    ? "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', SimSun, Georgia, serif"
    : "'Cormorant Garamond', Georgia, serif";

  const dishesHTML = menu.dishes.map((dish, i) => `
    <div class="dish">
      <div class="dish-header">
        <div class="dish-name-section">
          <span class="dish-number">${String(i + 1).padStart(2, '0')}</span>
          <div class="dish-names">
            <h3 class="dish-name">${input.language === 'cn' && dish.nameCn ? dish.nameCn : dish.name}</h3>
            ${input.language === 'bilingual' && dish.nameCn ? `<p class="dish-name-cn">${dish.nameCn}</p>` : ''}
          </div>
        </div>
        <span class="dish-price">${symbol}${dish.cost}</span>
      </div>
      <p class="dish-intro">${dish.intro}</p>
      <div class="dish-details">
        ${dish.harvestCoords ? `<span class="detail"><span class="dot">◉</span> ${dish.harvestCoords}</span>` : ''}
        ${dish.harvestTime ? `<span class="detail"><span class="dot">◉</span> ${dish.harvestTime}</span>` : ''}
        ${dish.flavorMolecule ? `<span class="detail"><span class="dot">◉</span> ${dish.flavorMolecule}</span>` : ''}
        ${dish.unitCost ? `<span class="detail"><span class="dot">◉</span> ${dish.unitCost}</span>` : ''}
      </div>
    </div>
  `).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>WhatEat Menu</title>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400&family=Noto+Serif+SC:wght@400;500;600&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4;
      margin: 15mm 20mm;
    }
    
    @media print {
      html, body {
        width: 210mm;
        height: 297mm;
        margin: 0;
        padding: 0;
      }
      body {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    }
    
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    
    body {
      font-family: ${fontFamily};
      color: #2b2b2b;
      background: #faf8f5;
      line-height: 1.5;
      font-size: 11pt;
    }
    
    .container {
      max-width: 170mm;
      margin: 0 auto;
      padding: 10mm 0;
    }
    
    .header {
      text-align: center;
      margin-bottom: 8mm;
      padding-bottom: 6mm;
      border-bottom: 1px solid #e0d8c8;
    }
    
    .carte-blanche {
      color: #b8975b;
      font-size: 9pt;
      letter-spacing: 3px;
      text-transform: uppercase;
      margin-bottom: 4mm;
    }
    
    .title {
      font-size: 24pt;
      font-weight: 500;
      margin-bottom: 2mm;
      color: #2b2b2b;
    }
    
    .title-cn {
      font-size: 18pt;
      color: #666;
      margin-bottom: 2mm;
    }
    
    .symbol {
      font-size: 18pt;
      color: #b8975b;
    }
    
    .manifesto {
      text-align: center;
      padding: 6mm 10mm;
      margin-bottom: 8mm;
      border-top: 1px solid #e0d8c8;
      border-bottom: 1px solid #e0d8c8;
    }
    
    .manifesto p {
      font-style: italic;
      color: #555;
      font-size: 11pt;
      margin: 2mm 0;
    }
    
    .dish {
      margin-bottom: 6mm;
      padding-bottom: 5mm;
      border-bottom: 1px dotted #e0d8c8;
      page-break-inside: avoid;
    }
    
    .dish:last-of-type {
      border-bottom: none;
    }
    
    .dish-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 2mm;
    }
    
    .dish-name-section {
      display: flex;
      align-items: flex-start;
      gap: 3mm;
      flex: 1;
    }
    
    .dish-number {
      font-size: 24pt;
      color: #e0d8c8;
      font-weight: 300;
      line-height: 1;
      min-width: 12mm;
    }
    
    .dish-names {
      flex: 1;
    }
    
    .dish-name {
      font-size: 14pt;
      font-weight: 500;
      color: #2b2b2b;
      line-height: 1.3;
    }
    
    .dish-name-cn {
      font-size: 12pt;
      color: #666;
      margin-top: 1mm;
    }
    
    .dish-price {
      font-size: 13pt;
      color: #b8975b;
      font-weight: 500;
      white-space: nowrap;
      margin-left: 4mm;
    }
    
    .dish-intro {
      color: #555;
      font-size: 10pt;
      line-height: 1.6;
      margin-bottom: 3mm;
      margin-left: 15mm;
    }
    
    .dish-details {
      margin-left: 15mm;
      display: flex;
      flex-direction: column;
      gap: 1.5mm;
    }
    
    .detail {
      font-size: 9pt;
      color: #777;
      display: flex;
      align-items: flex-start;
      gap: 2mm;
    }
    
    .dot {
      color: #b8975b;
      flex-shrink: 0;
    }
    
    .total-section {
      margin-top: 8mm;
      padding-top: 6mm;
      border-top: 1px solid #e0d8c8;
    }
    
    .total {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6mm;
    }
    
    .total-label {
      font-size: 12pt;
      color: #666;
    }
    
    .total-amount {
      font-size: 20pt;
      color: #2b2b2b;
      font-weight: 500;
    }
    
    .chefs-notes {
      background: #f5f3ef;
      padding: 5mm;
      border-radius: 2mm;
      margin-bottom: 6mm;
    }
    
    .chefs-notes-title {
      font-size: 9pt;
      color: #b8975b;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 3mm;
    }
    
    .chefs-notes-content {
      font-size: 10pt;
      color: #555;
      line-height: 1.6;
      white-space: pre-line;
    }
    
    .footer {
      text-align: center;
      margin-top: 8mm;
      padding-top: 5mm;
      border-top: 1px solid #e0d8c8;
    }
    
    .footer p {
      font-size: 9pt;
      color: #999;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <p class="carte-blanche">Carte Blanche</p>
      <h1 class="title">${input.language === 'cn' && menu.carteBlanche.phraseCn ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}</h1>
      ${input.language === 'bilingual' && menu.carteBlanche.phraseCn ? `<p class="title-cn">${menu.carteBlanche.phraseCn}</p>` : ''}
      <p class="symbol">${menu.carteBlanche.symbol}</p>
    </div>

    <div class="manifesto">
      ${menu.manifesto.map(line => `<p>${line}</p>`).join('')}
    </div>

    ${dishesHTML}

    <div class="total-section">
      <div class="total">
        <span class="total-label">Total per person</span>
        <span class="total-amount">${symbol}${menu.totalCost}</span>
      </div>
      
      ${menu.chefsNotes ? `
        <div class="chefs-notes">
          <p class="chefs-notes-title">Chef's Notes</p>
          <p class="chefs-notes-content">${menu.chefsNotes}</p>
        </div>
      ` : ''}
    </div>

    <div class="footer">
      <p>Generated by WhatEat • ${input.location} • ${new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
    </div>
  </div>
</body>
</html>`;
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

Generated by WhatEat`;
}