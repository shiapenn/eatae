import { useState, useRef, useEffect } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

interface PdfTemplate {
  id: string;
  name: string;
  background: string;
  textColor: string;
  accentColor: string;
}

interface MenuData {
  carteBlanche: {
    phrase: string;
    phraseCn?: string;
    symbol: string;
  };
  manifesto: string[];
  dishes: Array<{
    name: string;
    nameCn?: string;
    cost: number;
    intro: string;
  }>;
  totalCost: number;
}

interface InputData {
  location: string;
  date: string;
  currency: string;
  language: 'en' | 'cn' | 'bilingual';
  atmosphere?: string;
  atmosphereData?: {
    colorAccent?: string;
    name?: string;
  };
}

interface ExportPdfDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menu: MenuData;
  input: InputData;
  currencySymbol: string;
}

// Standard templates (7 options)
const STANDARD_TEMPLATES: PdfTemplate[] = [
  {
    id: 'classic-ivory',
    name: 'Classic Ivory',
    background: 'linear-gradient(180deg, #faf8f5 0%, #f5f0e8 100%)',
    textColor: '#2b2b2b',
    accentColor: '#b8975b',
  },
  {
    id: 'midnight-gold',
    name: 'Midnight Gold',
    background: 'linear-gradient(180deg, #1a1a2e 0%, #16213e 100%)',
    textColor: '#f5f5f5',
    accentColor: '#d4af37',
  },
  {
    id: 'forest-sage',
    name: 'Forest Sage',
    background: 'linear-gradient(180deg, #2d3a2d 0%, #1e2d1e 100%)',
    textColor: '#e8ede8',
    accentColor: '#8fbc8f',
  },
  {
    id: 'ocean-mist',
    name: 'Ocean Mist',
    background: 'linear-gradient(180deg, #e8f4f8 0%, #d0e8f0 100%)',
    textColor: '#2c3e50',
    accentColor: '#4a90a4',
  },
  {
    id: 'warm-terracotta',
    name: 'Warm Terracotta',
    background: 'linear-gradient(180deg, #fdf5e6 0%, #f5e6d3 100%)',
    textColor: '#5d4e37',
    accentColor: '#cd853f',
  },
  {
    id: 'charcoal-silver',
    name: 'Charcoal Silver',
    background: 'linear-gradient(180deg, #3a3a3a 0%, #2a2a2a 100%)',
    textColor: '#e0e0e0',
    accentColor: '#c0c0c0',
  },
  {
    id: 'blush-rose',
    name: 'Blush Rose',
    background: 'linear-gradient(180deg, #fff5f5 0%, #ffe4e1 100%)',
    textColor: '#4a3f3f',
    accentColor: '#c77d7d',
  },
];

// Atmosphere-specific templates generator
function getAtmosphereTemplates(atmosphereId: string, colorAccent: string): PdfTemplate[] {
  const parts = colorAccent.split(' ');
  const h = parseFloat(parts[0]) || 40;
  const s = parseFloat(parts[1]) || 50;
  const l = parseFloat(parts[2]) || 50;

  return [
    {
      id: `${atmosphereId}-light`,
      name: 'Light Harmony',
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 30)}%, 95%) 0%, hsl(${h}, ${Math.min(s, 25)}%, 90%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 20)}%, 20%)`,
      accentColor: `hsl(${h}, ${s}%, ${l}%)`,
    },
    {
      id: `${atmosphereId}-balanced`,
      name: 'Balanced Elegance',
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 15)}%, 98%) 0%, hsl(${h}, ${Math.min(s, 20)}%, 94%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 25)}%, 25%)`,
      accentColor: `hsl(${h}, ${Math.min(s + 10, 100)}%, ${Math.max(l - 10, 30)}%)`,
    },
    {
      id: `${atmosphereId}-dark`,
      name: 'Deep Reverie',
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 40)}%, 15%) 0%, hsl(${h}, ${Math.min(s, 35)}%, 10%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 20)}%, 90%)`,
      accentColor: `hsl(${h}, ${Math.min(s + 15, 100)}%, ${Math.min(l + 15, 70)}%)`,
    },
  ];
}

export function ExportPdfDialog({ open, onOpenChange, menu, input, currencySymbol }: ExportPdfDialogProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [isExporting, setIsExporting] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  const isStandard = !input.atmosphere || input.atmosphere === 'standard';

  const templates = isStandard
    ? STANDARD_TEMPLATES
    : getAtmosphereTemplates(
        input.atmosphere || 'standard',
        input.atmosphereData?.colorAccent || '40 50% 50%'
      );

  // Reset selection when dialog opens
  useEffect(() => {
    if (open && templates.length > 0) {
      setSelectedTemplate(templates[0].id);
    }
  }, [open]);

  const currentTemplate = templates.find(t => t.id === selectedTemplate) || templates[0];
  const isChinese = input.language === 'cn' || input.language === 'bilingual';

  const handleExport = async () => {
    if (!previewRef.current) return;

    setIsExporting(true);

    try {
      const canvas = await html2canvas(previewRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: null,
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`WhatEat-Menu-${new Date().toISOString().split('T')[0]}.pdf`);

      onOpenChange(false);
    } catch (error) {
      console.error('PDF export failed:', error);
    } finally {
      setIsExporting(false);
    }
  };

  if (!currentTemplate) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl h-[85vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-6 py-4 border-b">
          <DialogTitle>Export PDF</DialogTitle>
        </DialogHeader>

        <div className="flex flex-1 min-h-0">
          {/* Left: Template Selection */}
          <div className="w-64 border-r bg-muted/30 flex-shrink-0">
            <div className="p-4">
              <p className="text-sm font-medium mb-3">
                {isStandard ? 'Choose a Template' : `${input.atmosphereData?.name || 'Seasonal'} Templates`}
              </p>
              <ScrollArea className="h-[calc(85vh-180px)]">
                <div className="space-y-2 pr-2">
                  {templates.map((template) => (
                    <button
                      key={template.id}
                      onClick={() => setSelectedTemplate(template.id)}
                      className={cn(
                        "w-full p-3 rounded-lg border text-left transition-all",
                        selectedTemplate === template.id
                          ? "border-gold ring-2 ring-gold/20 bg-gold/5"
                          : "border-border hover:border-gold/50 hover:bg-muted/50"
                      )}
                    >
                      <div
                        className="h-12 rounded-md mb-2 border"
                        style={{ background: template.background }}
                      />
                      <p className="text-sm font-medium">{template.name}</p>
                    </button>
                  ))}
                </div>
              </ScrollArea>
            </div>
          </div>

          {/* Right: Preview */}
          <div className="flex-1 p-6 overflow-auto bg-muted/20">
            <p className="text-sm text-muted-foreground mb-4">Preview (A4)</p>
            <div className="flex justify-center">
              <div className="origin-top" style={{ transform: 'scale(0.45)' }}>
                <div
                  ref={previewRef}
                  className="shadow-2xl"
                  style={{
                    width: '210mm',
                    height: '297mm',
                    background: currentTemplate.background,
                  }}
                >
                  <div 
                    className="h-full flex flex-col"
                    style={{ 
                      color: currentTemplate.textColor,
                      padding: '15mm',
                    }}
                  >
                    {/* Header */}
                    <header className="text-center mb-8">
                      <p
                        className="text-xs tracking-[0.3em] uppercase mb-3"
                        style={{ color: currentTemplate.accentColor }}
                      >
                        Carte Blanche
                      </p>
                      <h1
                        className="text-3xl mb-2"
                        style={{ 
                          fontFamily: isChinese 
                            ? "'Noto Serif SC', serif" 
                            : "'Cormorant Garamond', serif" 
                        }}
                      >
                        {input.language === 'cn' ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
                      </h1>
                      {input.language === 'bilingual' && menu.carteBlanche.phraseCn && (
                        <p className="text-lg opacity-70 mb-2">{menu.carteBlanche.phraseCn}</p>
                      )}
                      <p className="text-lg" style={{ color: currentTemplate.accentColor }}>
                        {menu.carteBlanche.symbol}
                      </p>
                    </header>

                    {/* Manifesto */}
                    <div
                      className="text-center py-6 mb-6 border-t border-b"
                      style={{ borderColor: `${currentTemplate.textColor}20` }}
                    >
                      {menu.manifesto.map((line, i) => (
                        <p key={i} className="italic text-sm opacity-80 mb-1 last:mb-0">
                          {line}
                        </p>
                      ))}
                    </div>

                    {/* Dishes */}
                    <div className="flex-1 space-y-4">
                      {menu.dishes.map((dish, index) => (
                        <div
                          key={index}
                          className="pb-3 border-b border-dotted"
                          style={{ borderColor: `${currentTemplate.textColor}15` }}
                        >
                          <div className="flex justify-between items-start mb-1">
                            <div className="flex items-start gap-3">
                              <span className="text-2xl opacity-20 font-light">
                                {String(index + 1).padStart(2, '0')}
                              </span>
                              <div>
                                <h3 className="text-lg font-medium">
                                  {input.language === 'cn' && dish.nameCn ? dish.nameCn : dish.name}
                                </h3>
                                {input.language === 'bilingual' && dish.nameCn && (
                                  <p className="text-sm opacity-60">{dish.nameCn}</p>
                                )}
                              </div>
                            </div>
                            <span className="text-base" style={{ color: currentTemplate.accentColor }}>
                              {currencySymbol}{dish.cost}
                            </span>
                          </div>
                          <p className="text-xs opacity-70 ml-10 line-clamp-2">{dish.intro}</p>
                        </div>
                      ))}
                    </div>

                    {/* Footer */}
                    <footer className="mt-auto pt-6 border-t" style={{ borderColor: `${currentTemplate.textColor}20` }}>
                      <div className="flex justify-between items-center mb-4">
                        <span className="text-sm opacity-70">Total per person</span>
                        <span className="text-xl font-medium">
                          {currencySymbol}{menu.totalCost}
                        </span>
                      </div>
                      <p className="text-center text-xs opacity-50">
                        Generated by WhatEat • {input.location} •{' '}
                        {new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                      </p>
                    </footer>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleExport} disabled={isExporting}>
            {isExporting ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-2" />
            )}
            Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
