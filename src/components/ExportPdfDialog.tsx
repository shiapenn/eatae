import { useState, useRef, useEffect } from "react";
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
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

// Menu content component for both preview and export
function MenuContent({ 
  menu, 
  input, 
  currencySymbol, 
  template,
  forExport = false 
}: { 
  menu: MenuData; 
  input: InputData; 
  currencySymbol: string;
  template: PdfTemplate;
  forExport?: boolean;
}) {
  const isChinese = input.language === 'cn' || input.language === 'bilingual';
  
  // Use pixel values for export (A4 at 96 DPI: 794 x 1123 px)
  const containerStyle = forExport ? {
    width: '794px',
    height: '1123px',
    background: template.background,
    color: template.textColor,
    padding: '60px',
    boxSizing: 'border-box' as const,
    fontFamily: isChinese 
      ? "'Noto Serif SC', 'Songti SC', serif" 
      : "'Cormorant Garamond', Georgia, serif",
  } : {
    width: '210mm',
    height: '297mm',
    background: template.background,
    color: template.textColor,
    padding: '15mm',
  };

  return (
    <div style={containerStyle}>
      <div 
        style={{ 
          height: '100%', 
          display: 'flex', 
          flexDirection: 'column' as const,
          fontFamily: isChinese 
            ? "'Noto Serif SC', 'Songti SC', serif" 
            : "'Cormorant Garamond', Georgia, serif",
        }}
      >
        {/* Header */}
        <header style={{ textAlign: 'center', marginBottom: forExport ? '32px' : '2rem' }}>
          <p
            style={{ 
              color: template.accentColor,
              fontSize: forExport ? '12px' : '0.75rem',
              letterSpacing: '0.3em',
              textTransform: 'uppercase',
              marginBottom: forExport ? '12px' : '0.75rem',
            }}
          >
            Carte Blanche
          </p>
          <h1
            style={{ 
              fontSize: forExport ? '32px' : '1.875rem',
              marginBottom: forExport ? '8px' : '0.5rem',
              fontWeight: 500,
              lineHeight: 1.3,
            }}
          >
            {input.language === 'cn' ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
          </h1>
          {input.language === 'bilingual' && menu.carteBlanche.phraseCn && (
            <p style={{ fontSize: forExport ? '20px' : '1.125rem', opacity: 0.7, marginBottom: forExport ? '8px' : '0.5rem' }}>
              {menu.carteBlanche.phraseCn}
            </p>
          )}
          <p style={{ fontSize: forExport ? '20px' : '1.125rem', color: template.accentColor }}>
            {menu.carteBlanche.symbol}
          </p>
        </header>

        {/* Manifesto */}
        <div
          style={{ 
            textAlign: 'center', 
            padding: forExport ? '24px 0' : '1.5rem 0',
            marginBottom: forExport ? '24px' : '1.5rem',
            borderTop: `1px solid ${template.textColor}20`,
            borderBottom: `1px solid ${template.textColor}20`,
          }}
        >
          {menu.manifesto.map((line, i) => (
            <p key={i} style={{ fontStyle: 'italic', fontSize: forExport ? '14px' : '0.875rem', opacity: 0.8, marginBottom: i < menu.manifesto.length - 1 ? (forExport ? '4px' : '0.25rem') : 0 }}>
              {line}
            </p>
          ))}
        </div>

        {/* Dishes */}
        <div style={{ flex: 1 }}>
          {menu.dishes.map((dish, index) => (
            <div
              key={index}
              style={{ 
                paddingBottom: forExport ? '12px' : '0.75rem',
                marginBottom: forExport ? '12px' : '0.75rem',
                borderBottom: `1px dotted ${template.textColor}15`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: forExport ? '4px' : '0.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: forExport ? '12px' : '0.75rem' }}>
                  <span style={{ fontSize: forExport ? '28px' : '1.5rem', opacity: 0.2, fontWeight: 300 }}>
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <h3 style={{ fontSize: forExport ? '18px' : '1.125rem', fontWeight: 500 }}>
                      {input.language === 'cn' && dish.nameCn ? dish.nameCn : dish.name}
                    </h3>
                    {input.language === 'bilingual' && dish.nameCn && (
                      <p style={{ fontSize: forExport ? '14px' : '0.875rem', opacity: 0.6 }}>{dish.nameCn}</p>
                    )}
                  </div>
                </div>
                <span style={{ fontSize: forExport ? '16px' : '1rem', color: template.accentColor }}>
                  {currencySymbol}{dish.cost}
                </span>
              </div>
              <p style={{ 
                fontSize: forExport ? '12px' : '0.75rem', 
                opacity: 0.7, 
                marginLeft: forExport ? '40px' : '2.5rem',
                lineHeight: 1.5,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical' as const,
                overflow: 'hidden',
              }}>
                {dish.intro}
              </p>
            </div>
          ))}
        </div>

        {/* Footer */}
        <footer style={{ marginTop: 'auto', paddingTop: forExport ? '24px' : '1.5rem', borderTop: `1px solid ${template.textColor}20` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: forExport ? '16px' : '1rem' }}>
            <span style={{ fontSize: forExport ? '14px' : '0.875rem', opacity: 0.7 }}>Total per person</span>
            <span style={{ fontSize: forExport ? '24px' : '1.25rem', fontWeight: 500 }}>
              {currencySymbol}{menu.totalCost}
            </span>
          </div>
          <p style={{ textAlign: 'center', fontSize: forExport ? '12px' : '0.75rem', opacity: 0.5 }}>
            Generated by WhatEat • {input.location} •{' '}
            {new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </footer>
      </div>
    </div>
  );
}

export function ExportPdfDialog({ open, onOpenChange, menu, input, currencySymbol }: ExportPdfDialogProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [isExporting, setIsExporting] = useState(false);
  const exportContainerRef = useRef<HTMLDivElement>(null);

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

  const handleExport = async () => {
    if (!currentTemplate) return;
    
    setIsExporting(true);

    try {
      // Create a temporary container for full-size rendering
      const tempContainer = document.createElement('div');
      tempContainer.style.position = 'absolute';
      tempContainer.style.left = '-9999px';
      tempContainer.style.top = '0';
      document.body.appendChild(tempContainer);

      // Render the menu content at full size
      const root = document.createElement('div');
      tempContainer.appendChild(root);
      
      // Create the content directly with inline styles for PDF
      const isChinese = input.language === 'cn' || input.language === 'bilingual';
      const fontFamily = isChinese 
        ? "'Noto Serif SC', 'Songti SC', serif" 
        : "'Cormorant Garamond', Georgia, serif";
      
      root.innerHTML = `
        <div style="width: 794px; height: 1123px; background: ${currentTemplate.background}; color: ${currentTemplate.textColor}; padding: 60px; box-sizing: border-box; font-family: ${fontFamily};">
          <div style="height: 100%; display: flex; flex-direction: column;">
            <header style="text-align: center; margin-bottom: 32px;">
              <p style="color: ${currentTemplate.accentColor}; font-size: 12px; letter-spacing: 0.3em; text-transform: uppercase; margin-bottom: 12px; margin-top: 0;">
                Carte Blanche
              </p>
              <h1 style="font-size: 32px; margin-bottom: 8px; font-weight: 500; line-height: 1.3; margin-top: 0;">
                ${input.language === 'cn' && menu.carteBlanche.phraseCn ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
              </h1>
              ${input.language === 'bilingual' && menu.carteBlanche.phraseCn ? `
                <p style="font-size: 20px; opacity: 0.7; margin-bottom: 8px; margin-top: 0;">${menu.carteBlanche.phraseCn}</p>
              ` : ''}
              <p style="font-size: 20px; color: ${currentTemplate.accentColor}; margin: 0;">
                ${menu.carteBlanche.symbol}
              </p>
            </header>

            <div style="text-align: center; padding: 24px 0; margin-bottom: 24px; border-top: 1px solid ${currentTemplate.textColor}20; border-bottom: 1px solid ${currentTemplate.textColor}20;">
              ${menu.manifesto.map((line, i) => `
                <p style="font-style: italic; font-size: 14px; opacity: 0.8; margin: 0 0 ${i < menu.manifesto.length - 1 ? '4px' : '0'} 0;">
                  ${line}
                </p>
              `).join('')}
            </div>

            <div style="flex: 1;">
              ${menu.dishes.map((dish, index) => `
                <div style="padding-bottom: 12px; margin-bottom: 12px; border-bottom: 1px dotted ${currentTemplate.textColor}15;">
                  <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                    <div style="display: flex; align-items: flex-start; gap: 12px;">
                      <span style="font-size: 28px; opacity: 0.2; font-weight: 300;">
                        ${String(index + 1).padStart(2, '0')}
                      </span>
                      <div>
                        <h3 style="font-size: 18px; font-weight: 500; margin: 0;">
                          ${input.language === 'cn' && dish.nameCn ? dish.nameCn : dish.name}
                        </h3>
                        ${input.language === 'bilingual' && dish.nameCn ? `
                          <p style="font-size: 14px; opacity: 0.6; margin: 4px 0 0 0;">${dish.nameCn}</p>
                        ` : ''}
                      </div>
                    </div>
                    <span style="font-size: 16px; color: ${currentTemplate.accentColor};">
                      ${currencySymbol}${dish.cost}
                    </span>
                  </div>
                  <p style="font-size: 12px; opacity: 0.7; margin: 0 0 0 40px; line-height: 1.5; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;">
                    ${dish.intro}
                  </p>
                </div>
              `).join('')}
            </div>

            <footer style="margin-top: auto; padding-top: 24px; border-top: 1px solid ${currentTemplate.textColor}20;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                <span style="font-size: 14px; opacity: 0.7;">Total per person</span>
                <span style="font-size: 24px; font-weight: 500;">
                  ${currencySymbol}${menu.totalCost}
                </span>
              </div>
              <p style="text-align: center; font-size: 12px; opacity: 0.5; margin: 0;">
                Generated by WhatEat • ${input.location} • ${new Date(input.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
              </p>
            </footer>
          </div>
        </div>
      `;

      // Wait for fonts to load
      await document.fonts.ready;
      
      // Small delay to ensure rendering is complete
      await new Promise(resolve => setTimeout(resolve, 100));

      const canvas = await html2canvas(root.firstElementChild as HTMLElement, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: null,
        width: 794,
        height: 1123,
      });

      // Clean up temp container
      document.body.removeChild(tempContainer);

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
      <DialogContent className="max-w-5xl h-[85vh] flex flex-col p-0 gap-0" aria-describedby="export-pdf-description">
        <DialogHeader className="px-6 py-4 border-b">
          <DialogTitle>Export PDF</DialogTitle>
          <DialogDescription id="export-pdf-description">
            Select a template and preview your menu before exporting as PDF.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 min-h-0">
          {/* Left: Template Selection */}
          <div className="w-64 border-r bg-muted/30 flex-shrink-0">
            <div className="p-4">
              <p className="text-sm font-medium mb-3">
                {isStandard ? 'Choose a Template' : `${input.atmosphereData?.name || 'Seasonal'} Templates`}
              </p>
              <ScrollArea className="h-[calc(85vh-220px)]">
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
              <div 
                className="origin-top shadow-2xl" 
                style={{ 
                  transform: 'scale(0.38)',
                  marginBottom: '-400px',
                }}
              >
                <MenuContent
                  menu={menu}
                  input={input}
                  currencySymbol={currencySymbol}
                  template={currentTemplate}
                  forExport={false}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t flex justify-end gap-2">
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
