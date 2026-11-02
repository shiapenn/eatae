// ExportPdfDialog
//
// ## Modification Guide
// - Layout sizing: edit `src/lib/pdf/renderSpec.ts` (single source of truth
//   shared with AdminExportDialog).
// - PDF/JPG capture and library loading: `src/lib/pdf/pdfExporter.ts`.
// - Menu HTML template: `src/lib/pdf/menuTemplate.ts` (shared with admin).
// - Render paths: server first (Cloudflare primary, Browserless fallback); if the
//   server fails, the browser renders the card plus one recipe page per dish
//   (`recipePages.ts`). Recipes load BEFORE authorization, so a recipe failure
//   never uses a PDF credit and the browser never ships a menu-only PDF.
//   This file owns the dialog UI, template selection, and a thin React
//   wrapper that renders the same HTML used for capture so the preview is
//   true WYSIWYG.
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { PdfTemplate, getTemplatesForAtmosphere } from "@/lib/pdf/templates";
import { generateSafeFilename } from "@/lib/pdf/pdfUtils";
import { sanitizeField } from "@/lib/sanitize";
import { getDynamicSizing } from "@/lib/pdf/renderSpec";
import { exportToPdf, exportMenuWithRecipesPdf } from "@/lib/pdf/pdfExporter";
import { buildRecipePagesHtml, type RecipeLike } from "@/lib/pdf/recipePages";
import { toast } from "sonner";
import { A4_HEIGHT, A4_WIDTH } from "@/lib/pdf/types";
import { buildMenuHtml, type MenuTemplateInput } from "@/lib/pdf/menuTemplate";
import { runAuthorizedExport } from "@/lib/pdf/authorizedExport";
import { supabase } from "@/integrations/supabase/client";

interface MenuData {
  carteBlanche: { phrase: string; phraseCn?: string; symbol: string };
  manifesto: string[];
  dishes: Array<{ name: string; nameCn?: string; cost: number; intro: string }>;
  totalCost: number;
}

interface InputData {
  location: string;
  date: string;
  currency: string;
  persons: number;
  language: "en" | "cn";
  atmosphere?: string;
  atmosphereData?: {
    colorAccent?: string;
    name?: string;
    visualIdentity?: import("@/data/cultural-events/visualIdentity").VisualIdentity;
  };
}

interface ExportPdfDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menu: MenuData;
  input: InputData;
  currencySymbol: string;
  menuId?: string;
  authorizeExport: () => Promise<boolean>;
  /** Fresh full recipes for the browser fallback (null = not available). */
  loadRecipes?: () => Promise<RecipeLike[] | null>;
  onExportSuccess?: () => void;
}

// Sanitize an entire menu payload once so both preview and capture share
// identical, pre-sanitized inputs to buildMenuHtml.
function sanitizeMenuForTemplate(menu: MenuData): MenuData {
  return {
    carteBlanche: {
      phrase: sanitizeField(menu.carteBlanche.phrase),
      phraseCn: menu.carteBlanche.phraseCn ? sanitizeField(menu.carteBlanche.phraseCn) : undefined,
      symbol: sanitizeField(menu.carteBlanche.symbol),
    },
    manifesto: menu.manifesto.map((line) => sanitizeField(line)),
    dishes: menu.dishes.map((d) => ({
      name: sanitizeField(d.name),
      nameCn: d.nameCn ? sanitizeField(d.nameCn) : undefined,
      cost: d.cost,
      intro: sanitizeField(d.intro),
    })),
    totalCost: menu.totalCost,
  };
}

function usePreviewScale(containerRef: React.RefObject<HTMLDivElement>, isMobile: boolean) {
  const [scale, setScale] = useState(0.38);
  useEffect(() => {
    const updateScale = () => {
      if (!containerRef.current) return;
      const containerWidth = containerRef.current.clientWidth - (isMobile ? 32 : 48);
      const containerHeight = containerRef.current.clientHeight - (isMobile ? 40 : 80);
      const widthScale = containerWidth / A4_WIDTH;
      const heightScale = containerHeight / A4_HEIGHT;
      const maxScale = isMobile ? 0.35 : 0.5;
      const newScale = Math.min(widthScale, heightScale, maxScale);
      setScale(Math.max(isMobile ? 0.18 : 0.25, newScale));
    };
    updateScale();
    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, [containerRef, isMobile]);
  return scale;
}

export function ExportPdfDialog({
  open,
  onOpenChange,
  menu,
  input,
  currencySymbol,
  menuId,
  authorizeExport,
  loadRecipes,
  onExportSuccess,
}: ExportPdfDialogProps) {
  const { t } = useLanguage();
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [isExporting, setIsExporting] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const previewScale = usePreviewScale(previewContainerRef, isMobile);

  const isStandard = !input.atmosphere || input.atmosphere === "standard";
  const templates = getTemplatesForAtmosphere(input.atmosphere, input.atmosphereData);

  useEffect(() => {
    if (open && templates.length > 0) {
      setSelectedTemplate(templates[0].id);
    }
  }, [open, templates.length]);

  const currentTemplate = templates.find((tpl) => tpl.id === selectedTemplate) || templates[0];

  const sanitizedMenu = useMemo(() => sanitizeMenuForTemplate(menu), [menu]);
  const sanitizedLocation = useMemo(() => sanitizeField(input.location), [input.location]);

  const i18nBundle = useMemo(
    () => ({
      carteBlancheLabel: t.exportPdf?.carteBlanche || "Carte Blanche",
      totalPerPerson: t.exportPdf?.totalPerPerson || t.menuOutput.totalPerPerson,
      footerGenerated: t.exportPdf?.generatedBy || t.menuOutput.footerGenerated,
    }),
    [t]
  );

  const buildHtml = useCallback(
    (template: PdfTemplate, forExport: boolean): string => {
      const sizing = getDynamicSizing(sanitizedMenu.dishes.length, forExport);
      const params: MenuTemplateInput = {
        menu: sanitizedMenu,
        input: {
          location: sanitizedLocation,
          date: input.date,
          currency: currencySymbol,
          persons: input.persons,
          language: input.language,
        },
        template,
        sizing,
        i18n: i18nBundle,
      };
      return buildMenuHtml(params);
    },
    [
      sanitizedMenu,
      sanitizedLocation,
      input.date,
      input.persons,
      input.language,
      currencySymbol,
      i18nBundle,
    ]
  );

  const cleanupTempContainer = useCallback((container: HTMLElement | null) => {
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }, []);

  const handleExport = async () => {
    if (!currentTemplate) return;
    setIsExporting(true);
    const filename = generateSafeFilename(input.location, input.date, input.language);

    if (menuId) {
      try {
        const { data, error } = await supabase.functions.invoke("export-menu", {
          body: {
            menuId,
            type: "menu_pdf",
            format: "pdf",
            language: input.language === "cn" ? "zh" : "en",
            // Template choice travels with the request: validated tokens for
            // recipe pages plus the exact preview card the user approved.
            templateId: currentTemplate.id,
            template: {
              background: currentTemplate.background,
              textColor: currentTemplate.textColor,
              accentColor: currentTemplate.accentColor,
            },
            menuCardHtml: buildHtml(currentTemplate, true),
          },
        });

        if (!error && data?.allowed && data?.downloadUrl) {
          const link = document.createElement("a");
          link.href = data.downloadUrl;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          link.remove();

          onExportSuccess?.();
          onOpenChange(false);
          setIsExporting(false);
          return;
        }
      } catch (serverErr) {
        console.warn("Unified server export fallback to client render:", serverErr);
      }
    }

    let tempContainer: HTMLDivElement | null = null;

    try {
      // Owner menu exports include every recipe; load them before any credit is used.
      let recipePages: string[] | null = null;
      if (menuId && loadRecipes) {
        const recipes = await loadRecipes().catch(() => null);
        if (!recipes) {
          toast.error(t.exportFailures.recipesUnavailable);
          return;
        }
        recipePages = buildRecipePagesHtml(menu.dishes, recipes, input.language);
      }
      tempContainer = document.createElement("div");
      tempContainer.style.position = "absolute";
      tempContainer.style.left = "-9999px";
      tempContainer.style.top = "0";
      document.body.appendChild(tempContainer);

      tempContainer.innerHTML = buildHtml(currentTemplate, true);
      const contentElement = tempContainer.firstElementChild as HTMLElement;
      const innerContent = contentElement.firstElementChild as HTMLElement;

      // Pre-measure: drop fixed height to read natural content height,
      // then scale down if it would overflow A4.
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

      const filename = generateSafeFilename(input.location, input.date, input.language);
      if (
        !(await runAuthorizedExport(authorizeExport, () =>
          recipePages
            ? exportMenuWithRecipesPdf(contentElement, recipePages, filename)
            : exportToPdf(contentElement, filename)
        ))
      )
        return;

      cleanupTempContainer(tempContainer);
      tempContainer = null;
      onExportSuccess?.();
      onOpenChange(false);
    } catch (error) {
      console.error("PDF export failed:", error);
    } finally {
      cleanupTempContainer(tempContainer);
      setIsExporting(false);
    }
  };

  if (!currentTemplate) return null;
  const previewMarginBottom = -(A4_HEIGHT * (1 - previewScale));
  const previewHtml = buildHtml(currentTemplate, false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex flex-col p-0 gap-0",
          "w-dialog-viewport max-w-5xl",
          "h-[90vh] md:h-[85vh]"
        )}
        aria-describedby="export-pdf-description"
      >
        <DialogHeader className="px-4 md:px-6 py-3 md:py-4 border-b flex-shrink-0">
          <DialogTitle className="text-base md:text-lg">
            {t.exportPdf?.title || "Export PDF"}
          </DialogTitle>
          <DialogDescription id="export-pdf-description" className="text-xs md:text-sm">
            {t.exportPdf?.description ||
              "Select a template and preview your menu before exporting as PDF."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
          <div
            className={cn(
              "border-b md:border-b-0 md:border-r bg-muted/30 flex-shrink-0",
              "md:w-64"
            )}
          >
            <div className="p-3 md:p-4">
              <p className="text-xs md:text-sm font-medium mb-2 md:mb-3">
                {isStandard
                  ? t.exportPdf?.chooseTemplate || "Choose a Template"
                  : `${input.atmosphereData?.name || "Seasonal"} ${t.exportPdf?.templates || "Templates"}`}
              </p>

              <div className="md:hidden">
                <ScrollArea className="w-full">
                  <div className="flex gap-2 pb-2">
                    {templates.map((template) => (
                      <button
                        key={template.id}
                        onClick={() => setSelectedTemplate(template.id)}
                        className={cn(
                          "flex-shrink-0 w-28 p-2 rounded-lg border text-left transition-all",
                          selectedTemplate === template.id
                            ? "border-gold ring-2 ring-gold/20 bg-gold/5"
                            : "border-border hover:border-gold/50 hover:bg-muted/50 active:border-gold/50 active:bg-muted/50"
                        )}
                      >
                        <div
                          className="h-8 rounded-md mb-1.5 border"
                          style={{ background: template.background }}
                        />
                        <p className="text-xs font-medium truncate">{template.name}</p>
                        {template.seasonName !== "Standard" && (
                          <p className="text-xs text-muted-foreground truncate">
                            {template.seasonName} · {template.moodName}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                </ScrollArea>
              </div>

              <ScrollArea className="hidden md:block h-[calc(85vh-220px)]">
                <div className="space-y-2 pr-2">
                  {templates.map((template) => (
                    <button
                      key={template.id}
                      onClick={() => setSelectedTemplate(template.id)}
                      className={cn(
                        "w-full p-3 rounded-lg border text-left transition-all",
                        selectedTemplate === template.id
                          ? "border-gold ring-2 ring-gold/20 bg-gold/5"
                          : "border-border hover:border-gold/50 hover:bg-muted/50 active:border-gold/50 active:bg-muted/50"
                      )}
                    >
                      <div
                        className="h-12 rounded-md mb-2 border"
                        style={{ background: template.background }}
                      />
                      <p className="text-sm font-medium">{template.name}</p>
                      {template.seasonName !== "Standard" && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {template.seasonName} · {template.moodName}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              </ScrollArea>
            </div>
          </div>

          <div
            ref={previewContainerRef}
            className="flex-1 p-3 md:p-6 overflow-auto bg-muted/20 min-h-0"
          >
            <p className="text-xs md:text-sm text-muted-foreground mb-2 md:mb-4">
              {t.exportPdf?.preview || "Preview"} (A4)
            </p>
            <div className="flex justify-center">
              <div
                className="origin-top shadow-2xl"
                style={{
                  transform: `scale(${previewScale})`,
                  marginBottom: `${previewMarginBottom}px`,
                }}
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          </div>
        </div>

        <DialogFooter className="px-4 md:px-6 py-3 md:py-4 border-t flex-shrink-0 flex flex-row justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            size={isMobile ? "sm" : "default"}
          >
            {t.common.cancel}
          </Button>
          <Button
            variant="hero"
            onClick={handleExport}
            disabled={isExporting}
            size={isMobile ? "sm" : "default"}
          >
            {isExporting ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-2" />
            )}
            {isExporting
              ? t.exportPdf?.exporting || "Exporting..."
              : t.exportPdf?.export || "Export"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
