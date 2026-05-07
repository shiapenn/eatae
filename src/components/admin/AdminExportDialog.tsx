// AdminExportDialog
//
// ## Modification Guide
// - Layout sizing lives in `src/lib/pdf/renderSpec.ts` and is shared with the
//   user-facing ExportPdfDialog.
// - Full-Menu HTML template: `src/lib/pdf/menuTemplate.ts` (single source of
//   truth shared with the user dialog).
// - Per-dish recipe page template: `src/lib/pdf/dishTemplate.ts`.
// - PDF/JPG capture: `src/lib/pdf/pdfExporter.ts`.
// - This file owns the admin-only export UI (scope + format radios) and the
//   orchestration that wires the templates above into PDF/JPG output.
import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, Download, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import type { GeneratedMenu, MenuInput } from "@/types/menu";
import { getTemplatesForAtmosphere } from "@/lib/pdf/templates";
import { generateSafeFilename } from "@/lib/pdf/pdfUtils";
import { cn } from "@/lib/utils";
import { sanitizeField as s } from "@/lib/sanitize";
import { useLanguage } from "@/i18n/LanguageContext";
import { getDynamicSizing } from "@/lib/pdf/renderSpec";
import {
  exportToPdf,
  exportToJpg,
  createOffscreenContainer,
  fitToA4,
  exportDishesPdf,
} from "@/lib/pdf/pdfExporter";
import { A4_HEIGHT, A4_WIDTH } from "@/lib/pdf/types";
import { buildMenuHtml, type MenuTemplateData } from "@/lib/pdf/menuTemplate";
import { buildDishHtml, type DishTemplateDish } from "@/lib/pdf/dishTemplate";

type ExportScope = "dishes" | "menu";
type ExportFormat = "pdf" | "json" | "jpg";

interface AdminExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menuData: GeneratedMenu;
  inputData: MenuInput;
  menuId: string;
}

const SCOPE_OPTIONS = [
  {
    value: "dishes" as const,
    label: "Individual Dishes",
    description: "One dish per page with full recipe content",
  },
  {
    value: "menu" as const,
    label: "Full Menu",
    description: "Mirror the user-facing menu style",
    hasTemplates: true,
  },
];

const FORMAT_OPTIONS = [
  { value: "pdf" as const, label: "PDF", description: "A4 document format" },
  { value: "jpg" as const, label: "JPG", description: "High-resolution image (3x)" },
  { value: "json" as const, label: "JSON", description: "Raw data export" },
];

/** Sanitize the full menu payload once for the shared template. */
function sanitizeMenuForTemplate(menu: GeneratedMenu): MenuTemplateData {
  return {
    carteBlanche: {
      phrase: s(menu.carteBlanche.phrase),
      phraseCn: menu.carteBlanche.phraseCn ? s(menu.carteBlanche.phraseCn) : undefined,
      symbol: s(menu.carteBlanche.symbol),
    },
    manifesto: menu.manifesto.map((line) => s(line)),
    dishes: menu.dishes.map((d) => ({
      name: s(d.name),
      nameCn: d.nameCn ? s(d.nameCn) : undefined,
      cost: d.cost,
      intro: s(d.intro),
    })),
    totalCost: menu.totalCost,
  };
}

/** Sanitize a dish for the per-dish recipe template. */
function sanitizeDishForTemplate(dish: GeneratedMenu["dishes"][number]): DishTemplateDish {
  return {
    name: s(dish.name),
    nameCn: dish.nameCn ? s(dish.nameCn) : undefined,
    intro: s(dish.intro),
    cost: dish.cost,
    harvestCoords: dish.harvestCoords,
    harvestTime: dish.harvestTime,
    flavorMolecule: dish.flavorMolecule,
    recipe: dish.recipe,
  };
}

export function AdminExportDialog({
  open,
  onOpenChange,
  menuData,
  inputData,
  menuId,
}: AdminExportDialogProps) {
  const { t } = useLanguage();
  const [scope, setScope] = useState<ExportScope>("dishes");
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [isExporting, setIsExporting] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");

  const templates = getTemplatesForAtmosphere(inputData.atmosphere, inputData.atmosphereData);

  useEffect(() => {
    if (templates.length > 0 && !selectedTemplate) {
      setSelectedTemplate(templates[0].id);
    }
  }, [templates, selectedTemplate]);

  const currentTemplate = templates.find((tpl) => tpl.id === selectedTemplate) || templates[0];

  const cleanupTempContainer = useCallback((container: HTMLElement | null) => {
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }, []);

  /** Build the Full-Menu HTML using the shared template. */
  const buildFullMenuHtml = useCallback((): string => {
    if (!currentTemplate) throw new Error("No template selected");
    const sizing = getDynamicSizing(menuData.dishes.length, true);
    const sanitizedMenu = sanitizeMenuForTemplate(menuData);
    const currencySymbol = inputData.currency || "$";
    return buildMenuHtml({
      menu: sanitizedMenu,
      input: {
        location: s(inputData.location),
        date: inputData.date,
        currency: currencySymbol,
        persons: inputData.persons,
        language: inputData.language,
      },
      template: currentTemplate,
      sizing,
      i18n: {
        carteBlancheLabel: t.exportPdf?.carteBlanche || "Carte Blanche",
        totalPerPerson: t.exportPdf?.totalPerPerson || t.menuOutput.totalPerPerson,
        footerGenerated: t.exportPdf?.generatedBy || t.menuOutput.footerGenerated,
      },
    });
  }, [currentTemplate, menuData, inputData, t]);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      if (format === "json") {
        exportAsJson();
      } else if (format === "jpg") {
        await exportAsJpg();
      } else if (scope === "menu") {
        await exportMenuPdf();
      } else {
        await exportDishesPdf();
      }
      toast.success("Export completed!");
      onOpenChange(false);
    } catch (error) {
      console.error("Export failed:", error);
      toast.error("Export failed. Please try again.");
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
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `eatae-${scope}-${menuId.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  /** Mount the rendered HTML into an offscreen but on-canvas-friendly container. */
  const createOffscreenContainer = (): HTMLDivElement => {
    const c = document.createElement("div");
    // CRITICAL: Use fixed positioning at origin with opacity 0 instead of left: -9999px.
    // html2canvas computes element coordinates relative to the viewport.
    c.style.position = "fixed";
    c.style.left = "0";
    c.style.top = "0";
    c.style.opacity = "0";
    c.style.pointerEvents = "none";
    c.style.zIndex = "-9999";
    document.body.appendChild(c);
    return c;
  };

  /** Apply the same overflow scale-down used by the user dialog. */
  const fitToA4 = (contentElement: HTMLElement) => {
    const innerContent = contentElement.firstElementChild as HTMLElement | null;
    contentElement.style.height = "auto";
    if (innerContent) innerContent.style.height = "auto";
    const naturalHeight = contentElement.scrollHeight;
    const scaleFactor = naturalHeight > A4_HEIGHT ? A4_HEIGHT / naturalHeight : 1;
    if (scaleFactor < 1) {
      contentElement.style.transform = `scale(${scaleFactor})`;
      contentElement.style.transformOrigin = "top left";
      contentElement.style.width = `${A4_WIDTH / scaleFactor}px`;
      contentElement.style.height = "auto";
    } else {
      contentElement.style.height = `${A4_HEIGHT}px`;
    }
  };

  const exportAsJpg = async () => {
    let tempContainer: HTMLDivElement | null = null;
    try {
      tempContainer = createOffscreenContainer();
      tempContainer.innerHTML = buildFullMenuHtml();
      const root = tempContainer.firstElementChild as HTMLElement;
      fitToA4(root);
      const jpgFilename = `eatae-${scope}-${menuId.slice(0, 8)}.jpg`;
      await exportToJpg(root, jpgFilename, { scale: 3 });
    } finally {
      cleanupTempContainer(tempContainer);
    }
  };

  const exportMenuPdf = async () => {
    if (!currentTemplate) return;
    let tempContainer: HTMLDivElement | null = null;
    try {
      tempContainer = createOffscreenContainer();
      tempContainer.innerHTML = buildFullMenuHtml();
      const root = tempContainer.firstElementChild as HTMLElement;
      fitToA4(root);

      await document.fonts.ready;
      await new Promise((resolve) => setTimeout(resolve, 100));

      const filename = generateSafeFilename(inputData.location, inputData.date, inputData.language);
      await exportToPdf(root, filename);
    } finally {
      cleanupTempContainer(tempContainer);
    }
  };

  const exportDishesPdf = async () => {
    let tempContainer: HTMLDivElement | null = null;
    try {
      tempContainer = createOffscreenContainer();

      const { default: jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      for (let i = 0; i < menuData.dishes.length; i++) {
        if (i > 0) pdf.addPage();
        const dish = sanitizeDishForTemplate(menuData.dishes[i]);
        tempContainer.innerHTML = buildDishHtml({
          dish,
          dishIndex: i,
          totalDishes: menuData.dishes.length,
          language: inputData.language,
        });
        const root = tempContainer.firstElementChild as HTMLElement;

        const canvas = await captureCanvas(root, { scale: PDF_PRESS_QUALITY.canvasScale });
        const imgData = canvas.toDataURL("image/jpeg", 0.98);
        // Press Quality: SLOW compression for maximum fidelity
        pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "SLOW");
      }

      pdf.save(`eatae-dishes-${menuId.slice(0, 8)}.pdf`);
    } finally {
      cleanupTempContainer(tempContainer);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Export Menu</DialogTitle>
          <DialogDescription>Choose export scope and format</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4 overflow-y-auto flex-1">
          <div className="space-y-3">
            <Label className="text-sm font-medium">Scope</Label>
            <RadioGroup
              value={scope}
              onValueChange={(v) => {
                setScope(v as ExportScope);
                setShowTemplates(v === "menu");
              }}
              className="space-y-2"
            >
              {SCOPE_OPTIONS.map((option) => {
                const isDisabled = format === "jpg" && option.value === "dishes";
                return (
                  <div key={option.value}>
                    <div
                      className={cn(
                        "flex items-start space-x-3 p-3 rounded-lg border transition-colors",
                        isDisabled && "opacity-50 cursor-not-allowed",
                        scope === option.value
                          ? "border-gold ring-1 ring-gold/20 bg-gold/5"
                          : "border-border hover:bg-muted/50"
                      )}
                    >
                      <RadioGroupItem
                        value={option.value}
                        id={`scope-${option.value}`}
                        className="mt-0.5"
                        disabled={isDisabled}
                      />
                      <Label htmlFor={`scope-${option.value}`} className="flex-1 cursor-pointer">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{option.label}</span>
                          {option.hasTemplates && scope === "menu" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-xs"
                              onClick={(e) => {
                                e.preventDefault();
                                setShowTemplates(!showTemplates);
                              }}
                            >
                              {showTemplates ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </Button>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                      </Label>
                    </div>

                    {option.value === "menu" &&
                      scope === "menu" &&
                      showTemplates &&
                      (format === "pdf" || format === "jpg") && (
                        <div className="mt-2 pl-8">
                          <ScrollArea className="w-full">
                            <div className="flex gap-2 pb-2">
                              {templates.map((template) => (
                                <button
                                  key={template.id}
                                  type="button"
                                  onClick={() => setSelectedTemplate(template.id)}
                                  className={cn(
                                    "flex-shrink-0 w-28 p-2 rounded-lg border text-left transition-all",
                                    selectedTemplate === template.id
                                      ? "border-gold ring-2 ring-gold/20 bg-gold/5"
                                      : "border-border hover:border-gold/50 hover:bg-muted/50"
                                  )}
                                >
                                  <div
                                    className="h-8 rounded-md mb-1.5 border"
                                    style={{ background: template.background }}
                                  />
                                  <p className="text-xs font-medium truncate">{template.name}</p>
                                  {template.seasonName !== "Standard" && (
                                    <p className="text-[10px] text-muted-foreground truncate">
                                      {template.seasonName} · {template.moodName}
                                    </p>
                                  )}
                                </button>
                              ))}
                            </div>
                          </ScrollArea>
                          <p className="text-[10px] text-muted-foreground mt-1">
                            {templates.length} template{templates.length !== 1 ? "s" : ""} available
                          </p>
                        </div>
                      )}
                  </div>
                );
              })}
            </RadioGroup>
          </div>

          <div className="space-y-3">
            <Label className="text-sm font-medium">Format</Label>
            <RadioGroup
              value={format}
              onValueChange={(v) => {
                const newFormat = v as ExportFormat;
                setFormat(newFormat);
                if (newFormat === "jpg" && scope !== "menu") {
                  setScope("menu");
                  setShowTemplates(true);
                }
              }}
              className="space-y-2"
            >
              {FORMAT_OPTIONS.map((option) => (
                <div
                  key={option.value}
                  className={cn(
                    "flex items-start space-x-3 p-3 rounded-lg border transition-colors",
                    format === option.value
                      ? "border-gold ring-1 ring-gold/20 bg-gold/5"
                      : "border-border hover:bg-muted/50"
                  )}
                >
                  <RadioGroupItem
                    value={option.value}
                    id={`format-${option.value}`}
                    className="mt-0.5"
                  />
                  <Label htmlFor={`format-${option.value}`} className="flex-1 cursor-pointer">
                    <span className="font-medium">{option.label}</span>
                    <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>
        </div>

        <DialogFooter className="flex-shrink-0">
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
