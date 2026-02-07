/**
 * Admin Menu Export Dialog
 * 
 * ## Modification Guide
 * - **Add Export Formats**: Extend FORMAT_OPTIONS array
 * - **Add Scopes**: Extend SCOPE_OPTIONS array  
 * - **Change PDF Styling**: Modify generateDishPdf or use pdfTemplates
 */

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Loader2, Download } from 'lucide-react';
import { toast } from 'sonner';
import jsPDF from 'jspdf';
import type { GeneratedMenu, MenuInput, Dish } from '@/types/menu';
import { STANDARD_TEMPLATES, getTemplatesForAtmosphere } from '@/lib/pdfTemplates';

type ExportScope = 'menu' | 'dishes';
type ExportFormat = 'pdf' | 'json';

interface AdminExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menuData: GeneratedMenu;
  inputData: MenuInput;
  menuId: string;
}

const SCOPE_OPTIONS = [
  { value: 'menu' as const, label: 'Full Menu', description: 'Mirror the user-facing menu style' },
  { value: 'dishes' as const, label: 'Individual Dishes', description: 'One dish per page, classic aesthetic' },
];

const FORMAT_OPTIONS = [
  { value: 'pdf' as const, label: 'PDF', description: 'A4 document format' },
  { value: 'json' as const, label: 'JSON', description: 'Raw data export' },
];

export function AdminExportDialog({
  open,
  onOpenChange,
  menuData,
  inputData,
  menuId,
}: AdminExportDialogProps) {
  const [scope, setScope] = useState<ExportScope>('menu');
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    
    try {
      if (format === 'json') {
        exportAsJson();
      } else if (scope === 'menu') {
        await exportMenuPdf();
      } else {
        await exportDishesPdf();
      }
      toast.success('Export completed!');
      onOpenChange(false);
    } catch (error) {
      console.error('Export failed:', error);
      toast.error('Export failed. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const exportAsJson = () => {
    const exportData = {
      menuId,
      exportedAt: new Date().toISOString(),
      scope,
      input: inputData,
      menu: menuData,
    };
    
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `whateat-${scope}-${menuId.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportMenuPdf = async () => {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 24;
    const contentWidth = pageWidth - margin * 2;
    
    // Get template based on atmosphere
    const templates = getTemplatesForAtmosphere(
      inputData.atmosphere,
      inputData.atmosphereData
    );
    const template = templates[0]; // Use first (light) template
    
    // Page 1: Header with Carte Blanche
    let y = margin;
    
    // Title
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(28);
    pdf.setTextColor(44, 44, 44);
    pdf.text(menuData.carteBlanche.phrase, pageWidth / 2, y, { align: 'center' });
    y += 12;
    
    if (menuData.carteBlanche.phraseCn) {
      pdf.setFontSize(18);
      pdf.text(menuData.carteBlanche.phraseCn, pageWidth / 2, y, { align: 'center' });
      y += 10;
    }
    
    // Symbol
    if (menuData.carteBlanche.symbol) {
      pdf.setFontSize(32);
      pdf.text(menuData.carteBlanche.symbol, pageWidth / 2, y + 8, { align: 'center' });
      y += 20;
    }
    
    // Divider
    pdf.setDrawColor(200, 200, 200);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 12;
    
    // Manifesto
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(11);
    pdf.setTextColor(100, 100, 100);
    menuData.manifesto.forEach((line) => {
      const lines = pdf.splitTextToSize(line, contentWidth);
      lines.forEach((l: string) => {
        if (y > pageHeight - margin - 20) {
          pdf.addPage();
          y = margin;
        }
        pdf.text(l, pageWidth / 2, y, { align: 'center' });
        y += 6;
      });
      y += 2;
    });
    
    y += 10;
    
    // Dishes
    pdf.setFont('helvetica', 'normal');
    menuData.dishes.forEach((dish, index) => {
      if (y > pageHeight - margin - 40) {
        pdf.addPage();
        y = margin;
      }
      
      // Dish name
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.setTextColor(44, 44, 44);
      pdf.text(dish.name, margin, y);
      
      // Cost
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(12);
      const costText = `${inputData.currency} ${dish.cost.toFixed(2)}`;
      pdf.text(costText, pageWidth - margin, y, { align: 'right' });
      y += 6;
      
      // Chinese name
      if (dish.nameCn) {
        pdf.setFontSize(12);
        pdf.setTextColor(100, 100, 100);
        pdf.text(dish.nameCn, margin, y);
        y += 6;
      }
      
      // Intro
      pdf.setFontSize(10);
      pdf.setTextColor(80, 80, 80);
      const introLines = pdf.splitTextToSize(dish.intro, contentWidth);
      introLines.forEach((l: string) => {
        pdf.text(l, margin, y);
        y += 5;
      });
      
      y += 8;
    });
    
    // Total
    y += 4;
    pdf.setDrawColor(200, 200, 200);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 8;
    
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(44, 44, 44);
    pdf.text('Total per person', margin, y);
    pdf.text(`${inputData.currency} ${menuData.totalCost.toFixed(2)}`, pageWidth - margin, y, { align: 'right' });
    
    // Chef's Notes
    if (menuData.chefsNotes) {
      y += 16;
      if (y > pageHeight - margin - 30) {
        pdf.addPage();
        y = margin;
      }
      
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.text("Chef's Notes", margin, y);
      y += 6;
      
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(10);
      pdf.setTextColor(80, 80, 80);
      const notesLines = pdf.splitTextToSize(menuData.chefsNotes, contentWidth);
      notesLines.forEach((l: string) => {
        if (y > pageHeight - margin) {
          pdf.addPage();
          y = margin;
        }
        pdf.text(l, margin, y);
        y += 5;
      });
    }
    
    // Footer
    pdf.setFontSize(8);
    pdf.setTextColor(150, 150, 150);
    pdf.text('Generated by WhatEat', pageWidth / 2, pageHeight - 10, { align: 'center' });
    
    pdf.save(`whateat-menu-${menuId.slice(0, 8)}.pdf`);
  };

  const exportDishesPdf = async () => {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 32;
    const contentWidth = pageWidth - margin * 2;
    
    menuData.dishes.forEach((dish, index) => {
      if (index > 0) pdf.addPage();
      
      let y = margin + 20;
      
      // Classic WhatEat aesthetic: neutral, minimalist, elegant
      
      // Dish number
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(160, 160, 160);
      pdf.text(`Dish ${index + 1} of ${menuData.dishes.length}`, pageWidth / 2, margin, { align: 'center' });
      
      // Dish name - large, elegant
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(24);
      pdf.setTextColor(44, 44, 44);
      const nameLines = pdf.splitTextToSize(dish.name, contentWidth);
      nameLines.forEach((line: string) => {
        pdf.text(line, pageWidth / 2, y, { align: 'center' });
        y += 10;
      });
      
      // Chinese name
      if (dish.nameCn) {
        y += 2;
        pdf.setFontSize(16);
        pdf.setTextColor(100, 100, 100);
        pdf.text(dish.nameCn, pageWidth / 2, y, { align: 'center' });
        y += 12;
      }
      
      // Elegant divider
      y += 8;
      pdf.setDrawColor(220, 220, 220);
      pdf.setLineWidth(0.3);
      pdf.line(pageWidth / 2 - 30, y, pageWidth / 2 + 30, y);
      y += 16;
      
      // Intro - generous whitespace
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(11);
      pdf.setTextColor(80, 80, 80);
      const introLines = pdf.splitTextToSize(dish.intro, contentWidth - 20);
      introLines.forEach((line: string) => {
        pdf.text(line, pageWidth / 2, y, { align: 'center' });
        y += 6;
      });
      
      y += 20;
      
      // Cost - subtle but clear
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(14);
      pdf.setTextColor(100, 100, 100);
      pdf.text(`${inputData.currency} ${dish.cost.toFixed(2)}`, pageWidth / 2, y, { align: 'center' });
      
      // Recipe details if available
      if (dish.recipe) {
        y += 24;
        
        // Ingredients
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(60, 60, 60);
        pdf.text('Ingredients', margin, y);
        y += 8;
        
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(80, 80, 80);
        dish.recipe.ingredients.forEach((ing) => {
          if (y > pageHeight - margin - 10) return;
          pdf.text(`• ${ing}`, margin + 4, y);
          y += 5;
        });
        
        y += 10;
        
        // Cooking time & servings
        if (dish.recipe.cookingTime || dish.recipe.servings) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(9);
          pdf.setTextColor(120, 120, 120);
          const metaText = [
            dish.recipe.cookingTime && `Time: ${dish.recipe.cookingTime}`,
            dish.recipe.servings && `Servings: ${dish.recipe.servings}`,
          ].filter(Boolean).join(' | ');
          pdf.text(metaText, margin, y);
        }
      }
      
      // Provenance details
      if (dish.harvestCoords || dish.harvestTime || dish.flavorMolecule) {
        const provenanceY = pageHeight - margin - 30;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(150, 150, 150);
        
        const provenanceItems = [
          dish.harvestCoords && `Origin: ${dish.harvestCoords}`,
          dish.harvestTime && `Season: ${dish.harvestTime}`,
          dish.flavorMolecule && `Key: ${dish.flavorMolecule}`,
        ].filter(Boolean);
        
        provenanceItems.forEach((item, i) => {
          pdf.text(item as string, pageWidth / 2, provenanceY + i * 4, { align: 'center' });
        });
      }
      
      // Footer
      pdf.setFontSize(8);
      pdf.setTextColor(180, 180, 180);
      pdf.text('WhatEat', pageWidth / 2, pageHeight - 12, { align: 'center' });
    });
    
    pdf.save(`whateat-dishes-${menuId.slice(0, 8)}.pdf`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Export Menu</DialogTitle>
          <DialogDescription>
            Choose export scope and format
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Scope Selection */}
          <div className="space-y-3">
            <Label className="text-sm font-medium">Scope</Label>
            <RadioGroup
              value={scope}
              onValueChange={(v) => setScope(v as ExportScope)}
              className="space-y-2"
            >
              {SCOPE_OPTIONS.map((option) => (
                <div
                  key={option.value}
                  className="flex items-start space-x-3 p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors"
                >
                  <RadioGroupItem value={option.value} id={`scope-${option.value}`} className="mt-0.5" />
                  <Label htmlFor={`scope-${option.value}`} className="flex-1 cursor-pointer">
                    <span className="font-medium">{option.label}</span>
                    <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          {/* Format Selection */}
          <div className="space-y-3">
            <Label className="text-sm font-medium">Format</Label>
            <RadioGroup
              value={format}
              onValueChange={(v) => setFormat(v as ExportFormat)}
              className="space-y-2"
            >
              {FORMAT_OPTIONS.map((option) => (
                <div
                  key={option.value}
                  className="flex items-start space-x-3 p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors"
                >
                  <RadioGroupItem value={option.value} id={`format-${option.value}`} className="mt-0.5" />
                  <Label htmlFor={`format-${option.value}`} className="flex-1 cursor-pointer">
                    <span className="font-medium">{option.label}</span>
                    <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isExporting}>
            Cancel
          </Button>
          <Button onClick={handleExport} disabled={isExporting}>
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Exporting...
              </>
            ) : (
              <>
                <Download className="h-4 w-4 mr-2" />
                Export
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
