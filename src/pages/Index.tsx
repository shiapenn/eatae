import { useState, useRef, useEffect, useCallback } from "react";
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
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import type { GeneratedMenu, MenuInput, Dish } from "@/types/menu";
import { STANDARD_TEMPLATES, getTemplatesForAtmosphere, PdfTemplate, generateSafeFilename } from "@/lib/pdfTemplates";
import {
  generatePdfVisualStyles,
  getInlinePatternSvg,
  getInlineTextureSvg,
  PAGE_BORDER_MARGIN,
} from "@/lib/pdfVisualElements";
import type { PatternId } from "@/data/design-tokens/patterns";
import type { TextureId } from "@/data/design-tokens/textures";
import type { BorderId } from "@/data/design-tokens/borders";
import { cn } from "@/lib/utils";

type ExportScope = "dishes" | "menu";
type ExportFormat = "pdf" | "json";

interface AdminExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menuData: GeneratedMenu;
  inputData: MenuInput;
  menuId: string;
}

const SCOPE_OPTIONS = [
  { value: "dishes" as const, label: "Individual Dishes", description: "One dish per page with full recipe content" },
  { value: "menu" as const, label: "Full Menu", description: "Mirror the user-facing menu style", hasTemplates: true },
];

const FORMAT_OPTIONS = [
  { value: "pdf" as const, label: "PDF", description: "A4 document format" },
  { value: "json" as const, label: "JSON", description: "Raw data export" },
];

// A4 dimensions at 96 DPI
const A4_WIDTH = 794;
const A4_HEIGHT = 1123;

// Dynamic sizing interface for adaptive layouts
interface DynamicSizing {
  dishPadding: string;
  dishMargin: string;
  dishNumberSize: string;
  dishNameSize: string;
  dishNameCnSize: string;
  dishCostSize: string;
  dishIntroSize: string;
  dishIntroMargin: string;
  manifestoPadding: string;
  manifestoMargin: string;
  manifestoFontSize: string;
  headerMargin: string;
  titleSize: string;
  subtitleSize: string;
  footerPadding: string;
}

/**
 * Get dynamic sizing based on dish count for PDF layouts
 * Matches ExportPdfDialog sizing to ensure consistency
 */
function getDynamicSizing(dishCount: number): DynamicSizing {
  // Standard sizing for 4-6 dishes
  if (dishCount <= 6) {
    return {
      dishPadding: "12px",
      dishMargin: "12px",
      dishNumberSize: "28px",
      dishNameSize: "18px",
      dishNameCnSize: "14px",
      dishCostSize: "16px",
      dishIntroSize: "12px",
      dishIntroMargin: "40px",
      manifestoPadding: "24px",
      manifestoMargin: "24px",
      manifestoFontSize: "14px",
      headerMargin: "32px",
      titleSize: "32px",
      subtitleSize: "20px",
      footerPadding: "24px",
    };
  }

  // Compact sizing for 7-9 dishes
  if (dishCount <= 9) {
    return {
      dishPadding: "8px",
      dishMargin: "8px",
      dishNumberSize: "22px",
      dishNameSize: "15px",
      dishNameCnSize: "12px",
      dishCostSize: "14px",
      dishIntroSize: "10px",
      dishIntroMargin: "32px",
      manifestoPadding: "16px",
      manifestoMargin: "16px",
      manifestoFontSize: "12px",
      headerMargin: "24px",
      titleSize: "28px",
      subtitleSize: "16px",
      footerPadding: "16px",
    };
  }

  // Ultra-compact sizing for 10-12 dishes
  return {
    dishPadding: "6px",
    dishMargin: "6px",
    dishNumberSize: "18px",
    dishNameSize: "13px",
    dishNameCnSize: "11px",
    dishCostSize: "12px",
    dishIntroSize: "9px",
    dishIntroMargin: "26px",
    manifestoPadding: "12px",
    manifestoMargin: "12px",
    manifestoFontSize: "11px",
    headerMargin: "16px",
    titleSize: "24px",
    subtitleSize: "14px",
    footerPadding: "12px",
  };
}
const CHINESE_FONT_FAMILY = "'Noto Serif SC', 'Songti SC', 'SimSun', 'STSong', serif";
const ENGLISH_FONT_FAMILY = "'Cormorant Garamond', Georgia, serif";

/**
 * Detect if text contains Chinese characters
 */
function containsChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

/**
 * Get appropriate font family based on text content
 */
function getFontFamily(text: string, preferChinese = false): string {
  if (preferChinese || containsChinese(text)) {
    return CHINESE_FONT_FAMILY;
  }
  return ENGLISH_FONT_FAMILY;
}

/**
 * SVG Icons as data URIs for html2canvas compatibility
 * html2canvas has bugs with inline SVG rendering - using <img> with data URIs fixes alignment
 */
const ICON_DATA_URIS = {
  warning: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>')}`,
  clock: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B8860B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12,6 12,12 16,14"/></svg>')}`,
  users: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B8860B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>')}`,
  chefHat: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#B8860B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" x2="18" y1="17" y2="17"/></svg>')}`,
  lightbulb: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B8860B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>')}`,
};

/**
 * Wait for all images in a container to load
 */
async function waitForImages(container: HTMLElement): Promise<void> {
  const images = container.querySelectorAll("img");
  const promises = Array.from(images).map((img) => {
    if (img.complete) return Promise.resolve();
    return new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve(); // Don't block on errors
    });
  });
  await Promise.all(promises);
}

export function AdminExportDialog({ open, onOpenChange, menuData, inputData, menuId }: AdminExportDialogProps) {
  const [scope, setScope] = useState<ExportScope>("dishes");
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [isExporting, setIsExporting] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");

  // Get available templates for Full Menu
  const templates = getTemplatesForAtmosphere(inputData.atmosphere, inputData.atmosphereData);

  // Set default template when templates change
  useEffect(() => {
    if (templates.length > 0 && !selectedTemplate) {
      setSelectedTemplate(templates[0].id);
    }
  }, [templates, selectedTemplate]);

  const currentTemplate = templates.find((t) => t.id === selectedTemplate) || templates[0];

  // Cleanup helper
  const cleanupTempContainer = useCallback((container: HTMLElement | null) => {
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }, []);

  const handleExport = async () => {
    setIsExporting(true);

    try {
      if (format === "json") {
        exportAsJson();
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
    link.download = `whateat-${scope}-${menuId.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  /**
   * Export Full Menu PDF using html2canvas (matches user experience)
   */
  const exportMenuPdf = async () => {
    if (!currentTemplate) return;

    let tempContainer: HTMLDivElement | null = null;
    const isChinese = inputData.language === "cn";
    const isBilingual = inputData.language === "bilingual";
    const fontSerif = ENGLISH_FONT_FAMILY;
    const fontSerifCn = CHINESE_FONT_FAMILY;

    try {
      tempContainer = document.createElement("div");
      // CRITICAL FIX: Position container in view (z-index -9999) instead of -9999px left.
      // This allows html2canvas to correctly calculate coordinates for images and borders.
      tempContainer.style.position = "fixed";
      tempContainer.style.left = "0";
      tempContainer.style.top = "0";
      tempContainer.style.zIndex = "-9999";

      document.body.appendChild(tempContainer);

      const root = document.createElement("div");
      tempContainer.appendChild(root);

      const getFont = (text: string, preferChinese = false) => {
        if (isChinese || preferChinese) return fontSerifCn;
        return containsChinese(text) ? fontSerifCn : fontSerif;
      };

      const hexToRgba = (hex: string, opacity: number) => {
        if (hex.startsWith("hsl")) {
          return hex.replace("hsl(", "hsla(").replace(")", `, ${opacity})`);
        }
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        if (result) {
          const r = parseInt(result[1], 16);
          const g = parseInt(result[2], 16);
          const b = parseInt(result[3], 16);
          return `rgba(${r}, ${g}, ${b}, ${opacity})`;
        }
        return `${hex}${Math.round(opacity * 255)
          .toString(16)
          .padStart(2, "0")}`;
      };

      const primaryColorForBorder = currentTemplate.primaryColor || currentTemplate.accentColor;
      const inlinePatternSvg = getInlinePatternSvg(
        currentTemplate.patternId as PatternId,
        primaryColorForBorder,
        currentTemplate.variant,
        A4_WIDTH,
        A4_HEIGHT,
      );
      const inlineTextureSvg = getInlineTextureSvg(
        currentTemplate.textureId as TextureId,
        currentTemplate.variant,
        A4_WIDTH,
        A4_HEIGHT,
      );

      const borderColor = hexToRgba(currentTemplate.textColor, 0.12);
      const borderColorLight = hexToRgba(currentTemplate.textColor, 0.08);
      const titleText =
        isChinese && menuData.carteBlanche.phraseCn ? menuData.carteBlanche.phraseCn : menuData.carteBlanche.phrase;
      const titleFont = getFont(titleText, isChinese);

      const showCulturalBadge =
        currentTemplate.moodName && currentTemplate.seasonName && currentTemplate.seasonName !== "Standard";
      const culturalBadgeHtml = showCulturalBadge
        ? `<p style="font-size: 10px; opacity: 0.5; margin-top: 8px; letter-spacing: 0.15em; text-transform: uppercase; margin-bottom: 0; font-family: ${fontSerif};">
            ${currentTemplate.seasonName} · ${currentTemplate.moodName}
          </p>`
        : "";

      const currencySymbol = inputData.currency || "$";

      // Get dynamic sizing based on dish count
      const sizing = getDynamicSizing(menuData.dishes.length);

      root.innerHTML = `
        <div style="width: ${A4_WIDTH}px; height: ${A4_HEIGHT}px; background: ${currentTemplate.background}; color: ${currentTemplate.textColor}; padding: ${PAGE_BORDER_MARGIN}px; box-sizing: border-box; font-family: ${fontSerif}; position: relative; overflow: hidden;">
          ${inlinePatternSvg}
          ${inlineTextureSvg}
          <div style="width: 100%; height: 100%; border: none; position: relative;">
            <div style="height: 100%; display: flex; flex-direction: column; padding: 48px; box-sizing: border-box;">
              <header style="text-align: center; margin-bottom: ${sizing.headerMargin};">
                <p style="color: ${currentTemplate.accentColor}; font-size: 12px; letter-spacing: 0.3em; text-transform: uppercase; margin-bottom: 12px; margin-top: 0; font-family: ${fontSerif};">
                  ${isChinese ? "全权委托" : "Carte Blanche"}
                </p>
                <h1 style="font-size: ${sizing.titleSize}; margin-bottom: 8px; font-weight: 500; line-height: 1.3; margin-top: 0; font-family: ${titleFont};">
                  ${titleText}
                </h1>
                ${
                  isBilingual && menuData.carteBlanche.phraseCn
                    ? `
                  <p style="font-size: ${sizing.subtitleSize}; opacity: 0.7; margin-bottom: 8px; margin-top: 0; font-family: ${fontSerifCn};">${menuData.carteBlanche.phraseCn}</p>
                `
                    : ""
                }
                <p style="font-size: ${sizing.subtitleSize}; color: ${currentTemplate.accentColor}; margin: 0;">
                  ${menuData.carteBlanche.symbol}
                </p>
                ${culturalBadgeHtml}
              </header>

              <div style="text-align: center; padding: ${sizing.manifestoPadding} 0; margin-bottom: ${sizing.manifestoMargin}; border-top: 1px solid ${borderColor}; border-bottom: 1px solid ${borderColor};">
                ${menuData.manifesto
                  .map(
                    (line, i) => `
                  <p style="font-style: italic; font-size: ${sizing.manifestoFontSize}; opacity: 0.8; margin: 0 0 ${i < menuData.manifesto.length - 1 ? "4px" : "0"} 0; font-family: ${getFont(line, isChinese)};">
                    ${line}
                  </p>
                `,
                  )
                  .join("")}
              </div>

              <div style="flex: 1;">
                ${menuData.dishes
                  .map((dish, index) => {
                    const dishNameText = isChinese && dish.nameCn ? dish.nameCn : dish.name;
                    const dishNameFont = getFont(dishNameText, isChinese);
                    return `
                  <div style="padding-bottom: ${sizing.dishPadding}; margin-bottom: ${sizing.dishMargin}; border-bottom: 1px dotted ${borderColorLight};">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 2px;">
                      <div style="display: flex; align-items: flex-start; gap: 8px;">
                        <span style="font-size: ${sizing.dishNumberSize}; opacity: 0.2; font-weight: 300; font-family: ${fontSerif};">
                          ${String(index + 1).padStart(2, "0")}
                        </span>
                        <div>
                          <h3 style="font-size: ${sizing.dishNameSize}; font-weight: 500; margin: 0; font-family: ${dishNameFont};">
                            ${dishNameText}
                          </h3>
                          ${
                            isBilingual && dish.nameCn
                              ? `
                            <p style="font-size: ${sizing.dishNameCnSize}; opacity: 0.6; margin: 4px 0 0 0; font-family: ${fontSerifCn};">${dish.nameCn}</p>
                          `
                              : ""
                          }
                        </div>
                      </div>
                      <span style="font-size: ${sizing.dishCostSize}; color: ${currentTemplate.accentColor}; font-family: ${fontSerif};">
                        ${currencySymbol}${dish.cost}
                      </span>
                    </div>
                    <p style="font-size: ${sizing.dishIntroSize}; opacity: 0.7; margin: 0 0 0 ${sizing.dishIntroMargin}; line-height: 1.4; font-family: ${getFont(dish.intro, isChinese)};">
                      ${dish.intro}
                    </p>
                  </div>
                `;
                  })
                  .join("")}
              </div>

              <footer style="margin-top: auto; padding-top: ${sizing.footerPadding}; border-top: 1px solid ${borderColor};">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <span style="font-size: ${sizing.manifestoFontSize}; opacity: 0.7; font-family: ${isChinese ? fontSerifCn : fontSerif};">Total per person</span>
                  <span style="font-size: ${sizing.titleSize}; font-weight: 500; font-family: ${fontSerif};">
                    ${currencySymbol}${menuData.totalCost}
                  </span>
                </div>
                <p style="text-align: center; font-size: ${sizing.dishIntroSize}; opacity: 0.5; margin: 0; font-family: ${isChinese ? fontSerifCn : fontSerif};">
                  Generated by Chef Yin • ${inputData.location} • ${new Date(inputData.date).toLocaleDateString(isChinese ? "zh-CN" : "en-US", { month: "long", day: "numeric", year: "numeric" })}
                </p>
              </footer>
            </div>
          </div>
        </div>
      `;

      await document.fonts.ready;
      await new Promise((resolve) => setTimeout(resolve, 100));

      const canvas = await html2canvas(root.firstElementChild as HTMLElement, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: null,
        width: A4_WIDTH,
        height: A4_HEIGHT,
        // Ensure scroll offset doesn't mess up calculation
        windowWidth: document.documentElement.offsetWidth,
        windowHeight: document.documentElement.offsetHeight,
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0,
      });

      cleanupTempContainer(tempContainer);
      tempContainer = null;

      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "MEDIUM");

      const filename = generateSafeFilename(inputData.location, inputData.date, inputData.language);
      pdf.save(filename);
    } finally {
      cleanupTempContainer(tempContainer);
    }
  };

  /**
   * Export Individual Dishes PDF with full recipe content
   * Matches the RecipeModal view: safety banner, cook time, servings, intro, ingredients, steps, tips, provenance
   */
  const exportDishesPdf = async () => {
    let tempContainer: HTMLDivElement | null = null;
    const isChinese = inputData.language === "cn";
    const isBilingual = inputData.language === "bilingual";

    try {
      tempContainer = document.createElement("div");
      // CRITICAL FIX: Position container in view (z-index -9999) instead of -9999px left.
      // This prevents elements from "floating" to 0,0 due to coordinate misalignment.
      tempContainer.style.position = "fixed";
      tempContainer.style.left = "0";
      tempContainer.style.top = "0";
      tempContainer.style.zIndex = "-9999";

      document.body.appendChild(tempContainer);

      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      for (let i = 0; i < menuData.dishes.length; i++) {
        if (i > 0) pdf.addPage();

        const dish = menuData.dishes[i];
        const root = document.createElement("div");
        tempContainer.innerHTML = "";
        tempContainer.appendChild(root);

        const dishNameText = isChinese && dish.nameCn ? dish.nameCn : dish.name;
        const fontFamily = getFontFamily(dishNameText, isChinese);
        const chineseFontFamily = CHINESE_FONT_FAMILY;
        const englishFontFamily = ENGLISH_FONT_FAMILY;

        // Build ingredients HTML - using Table + Inline Block to ensure alignment
        const ingredientsHtml = dish.recipe?.ingredients
          ? (Array.isArray(dish.recipe.ingredients)
              ? dish.recipe.ingredients
              : Object.entries(dish.recipe.ingredients).map(([name, qty]) => `${qty} ${name}`)
            )
              .map(
                (ing) => `
              <div style="display: inline-block; width: 48%; vertical-align: top; margin-bottom: 8px;">
                 <table style="width: 100%; border-collapse: collapse;">
                   <tbody>
                     <tr>
                       <td style="width: 12px; vertical-align: top; padding-top: 6px;">
                         <div style="width: 6px; height: 6px; border-radius: 50%; background: #B8860B;"></div>
                       </td>
                       <td style="vertical-align: top;">
                         <span style="font-family: ${getFontFamily(String(ing), isChinese)}; line-height: 1.4; display: block;">${String(ing)}</span>
                       </td>
                     </tr>
                   </tbody>
                 </table>
              </div>
            `,
              )
              .join("")
          : "";

        // Build steps HTML - table layout
        const stepsHtml = dish.recipe?.steps
          ? dish.recipe.steps
              .map(
                (step, idx) => `
              <table style="width: 100%; border-collapse: collapse; margin-bottom: 12px;">
                <tbody>
                  <tr>
                    <td style="width: 24px; vertical-align: top; padding-right: 12px;">
                      <div style="width: 24px; height: 24px; border-radius: 50%; background: rgba(184, 134, 11, 0.1); color: #B8860B; font-size: 12px; font-weight: 500; line-height: 24px; text-align: center; font-family: ${englishFontFamily}; display: block;">
                        ${idx + 1}
                      </div>
                    </td>
                    <td style="vertical-align: top;">
                      <p style="font-size: 12px; color: rgba(44, 44, 44, 0.8); line-height: 1.6; margin: 0; font-family: ${getFontFamily(step, isChinese)};">
                        ${step}
                      </p>
                    </td>
                  </tr>
                </tbody>
              </table>
            `,
              )
              .join("")
          : "";

        // Build tips HTML
        const tipsHtml = dish.recipe?.tips
          ? `
            <div style="background: rgba(184, 134, 11, 0.05); border-radius: 8px; padding: 16px; margin-top: 16px;">
              <table style="border-collapse: collapse; margin-bottom: 8px;">
                <tbody>
                  <tr>
                    <td style="width: 16px; vertical-align: middle; padding-right: 8px;">
                      <img src="${ICON_DATA_URIS.lightbulb}" width="16" height="16" style="display: block;" />
                    </td>
                    <td style="vertical-align: middle;">
                      <span style="font-size: 12px; font-weight: 500; color: #B8860B; font-family: ${englishFontFamily};">Chef's Tips</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <p style="font-size: 12px; color: rgba(44, 44, 44, 0.7); margin: 0; font-family: ${getFontFamily(dish.recipe.tips, isChinese)};">
                ${dish.recipe.tips}
              </p>
            </div>
          `
          : "";

        // Build provenance HTML
        const provenanceItems = [
          dish.harvestCoords &&
            `<span style="display: inline-block; margin-right: 16px; white-space: nowrap;"><span style="color: #B8860B;">◉</span> Origin: ${dish.harvestCoords}</span>`,
          dish.harvestTime &&
            `<span style="display: inline-block; margin-right: 16px; white-space: nowrap;"><span style="color: #B8860B;">◉</span> Season: ${dish.harvestTime}</span>`,
          dish.flavorMolecule &&
            `<span style="display: inline-block; margin-right: 16px; white-space: nowrap;"><span style="color: #B8860B;">◉</span> Key: ${dish.flavorMolecule}</span>`,
        ].filter(Boolean);

        const provenanceHtml =
          provenanceItems.length > 0
            ? `
            <div style="border-top: 1px solid rgba(120, 113, 108, 0.1); padding-top: 16px; margin-top: 16px;">
              <p style="font-size: 10px; font-weight: 500; color: #B8860B; text-transform: uppercase; letter-spacing: 0.15em; margin-bottom: 12px; font-family: ${englishFontFamily};">Provenance</p>
              <div style="font-size: 11px; color: #78716C;">
                ${provenanceItems.join("")}
              </div>
            </div>
          `
            : "";

        root.innerHTML = `
          <div style="width: ${A4_WIDTH}px; min-height: ${A4_HEIGHT}px; background: linear-gradient(180deg, hsl(40, 20%, 97%) 0%, hsl(40, 15%, 94%) 100%); color: #2C2C2C; padding: 48px; box-sizing: border-box; font-family: ${englishFontFamily};">
            <div style="text-align: center; margin-bottom: 24px;">
              <p style="font-size: 10px; color: #A0A0A0; margin-bottom: 8px;">
                Dish ${i + 1} of ${menuData.dishes.length}
              </p>
              <h1 style="font-size: 28px; font-weight: 500; margin: 0 0 8px 0; font-family: ${fontFamily};">
                ${dish.name}${isBilingual && dish.nameCn ? `, ${dish.nameCn}` : ""}
              </h1>
              ${
                !isBilingual && dish.nameCn && isChinese
                  ? ""
                  : dish.nameCn && !isBilingual
                    ? `
                <p style="font-size: 18px; color: #78716C; margin: 0; font-family: ${chineseFontFamily};">
                  ${dish.nameCn}
                </p>
              `
                    : ""
              }
            </div>

            <div style="background: rgba(251, 191, 36, 0.1); border: 1px solid rgba(251, 191, 36, 0.3); border-radius: 8px; padding: 12px 16px; margin-bottom: 24px;">
              <table style="width: 100%; border-collapse: collapse;">
                <tbody>
                  <tr>
                    <td style="width: 24px; vertical-align: top; padding-right: 8px;">
                      <img src="${ICON_DATA_URIS.warning}" width="20" height="20" style="display: block; margin-top: 2px;" />
                    </td>
                    <td style="vertical-align: top;">
                      <p style="font-size: 12px; font-weight: 600; color: #D97706; margin: 0 0 4px 0; font-family: ${englishFontFamily};">⚠ Safety First</p>
                      <p style="font-size: 11px; color: #92400E; margin: 0; line-height: 1.5; font-family: ${englishFontFamily};">
                        AI-generated recipes require verification. Consult food safety guidelines and use a thermometer for proteins. Allergen warnings may not be comprehensive.
                      </p>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

             ${
               dish.recipe?.cookingTime || dish.recipe?.servings
                 ? `
               <table style="margin-bottom: 20px; font-size: 13px; color: #78716C; border-collapse: collapse;">
                 <tbody>
                   <tr>
                     ${
                       dish.recipe?.cookingTime
                         ? `
                       <td style="vertical-align: middle; padding-right: ${dish.recipe?.servings ? "24px" : "0"};">
                         <table style="border-collapse: collapse;">
                           <tbody>
                             <tr>
                               <td style="width: 16px; vertical-align: middle; padding-right: 6px;">
                                 <img src="${ICON_DATA_URIS.clock}" width="16" height="16" style="display: block;" />
                               </td>
                               <td style="vertical-align: middle; white-space: nowrap; font-family: ${getFontFamily(dish.recipe.cookingTime, isChinese)};">
                                 ${dish.recipe.cookingTime}
                               </td>
                             </tr>
                           </tbody>
                         </table>
                       </td>
                     `
                         : ""
                     }
                     ${
                       dish.recipe?.servings
                         ? `
                       <td style="vertical-align: middle;">
                         <table style="border-collapse: collapse;">
                           <tbody>
                             <tr>
                               <td style="width: 16px; vertical-align: middle; padding-right: 6px;">
                                 <img src="${ICON_DATA_URIS.users}" width="16" height="16" style="display: block;" />
                               </td>
                               <td style="vertical-align: middle; white-space: nowrap; font-family: ${getFontFamily(String(dish.recipe.servings), isChinese)};">
                                 ${dish.recipe.servings}
                               </td>
                             </tr>
                           </tbody>
                         </table>
                       </td>
                     `
                         : ""
                     }
                   </tr>
                 </tbody>
               </table>
             `
                 : ""
             }

            <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
                <tr>
                  <td style="width: 4px; padding-right: 16px; vertical-align: top;">
                    <div style="width: 2px; height: 100%; min-height: 40px; background-color: #B8860B;"></div>
                  </td>
                  <td style="vertical-align: top;">
                    <p style="font-style: italic; color: #6B7280; margin: 0; font-size: 13px; line-height: 1.6; font-family: ${getFontFamily(dish.intro, isChinese)};">
                      ${dish.intro}
                    </p>
                  </td>
                </tr>
              </table>

            ${
              dish.recipe?.ingredients
                ? `
              <div style="margin-bottom: 24px;">
                 <table style="border-collapse: collapse; margin-bottom: 12px;">
                   <tbody>
                     <tr>
                       <td style="width: 20px; vertical-align: middle; padding-right: 8px;">
                         <img src="${ICON_DATA_URIS.chefHat}" width="20" height="20" style="display: block;" />
                       </td>
                       <td style="vertical-align: middle;">
                         <h3 style="font-size: 16px; font-weight: 500; margin: 0; font-family: ${englishFontFamily};">Ingredients</h3>
                       </td>
                     </tr>
                   </tbody>
                 </table>
                <div style="width: 100%; font-size: 12px; color: rgba(44, 44, 44, 0.8);">
                  ${ingredientsHtml}
                </div>
              </div>
            `
                : ""
            }

            ${
              dish.recipe?.steps
                ? `
              <div style="margin-bottom: 16px;">
                <h3 style="font-size: 16px; font-weight: 500; margin: 0 0 12px 0; font-family: ${englishFontFamily};">Instructions</h3>
                ${stepsHtml}
              </div>
            `
                : ""
            }

            ${tipsHtml}

            ${provenanceHtml}

            <div style="margin-top: auto; padding-top: 24px; text-align: center;">
              <p style="font-size: 10px; color: #B0B0B0; font-family: ${englishFontFamily};">Generated by Chef Yin</p>
            </div>
          </div>
        `;

        await document.fonts.ready;
        await waitForImages(root);
        await new Promise((resolve) => setTimeout(resolve, 50));

        const canvas = await html2canvas(root.firstElementChild as HTMLElement, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: null,
          // Explicitly set coordinates to prevent float misalignment
          windowWidth: document.documentElement.offsetWidth,
          windowHeight: document.documentElement.offsetHeight,
          x: 0,
          y: 0,
          scrollX: 0,
          scrollY: 0,
        });

        const imgData = canvas.toDataURL("image/jpeg", 0.95);
        pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "MEDIUM");
      }

      cleanupTempContainer(tempContainer);
      tempContainer = null;

      pdf.save(`whateat-dishes-${menuId.slice(0, 8)}.pdf`);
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
          {/* Scope Selection */}
          <div className="space-y-3">
            <Label className="text-sm font-medium">Scope</Label>
            <RadioGroup
              value={scope}
              onValueChange={(v) => {
                setScope(v as ExportScope);
                // Show templates automatically when Full Menu is selected
                if (v === "menu") {
                  setShowTemplates(true);
                } else {
                  setShowTemplates(false);
                }
              }}
              className="space-y-2"
            >
              {SCOPE_OPTIONS.map((option) => (
                <div key={option.value}>
                  <div
                    className={cn(
                      "flex items-start space-x-3 p-3 rounded-lg border transition-colors",
                      scope === option.value
                        ? "border-gold ring-1 ring-gold/20 bg-gold/5"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <RadioGroupItem value={option.value} id={`scope-${option.value}`} className="mt-0.5" />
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
                            {showTemplates ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                          </Button>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                    </Label>
                  </div>

                  {/* Template selector for Full Menu - horizontal scroll */}
                  {option.value === "menu" && scope === "menu" && showTemplates && format === "pdf" && (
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
                                  : "border-border hover:border-gold/50 hover:bg-muted/50",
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
              ))}
            </RadioGroup>
          </div>

          {/* Format Selection */}
          <div className="space-y-3">
            <Label className="text-sm font-medium">Format</Label>
            <RadioGroup value={format} onValueChange={(v) => setFormat(v as ExportFormat)} className="space-y-2">
              {FORMAT_OPTIONS.map((option) => (
                <div
                  key={option.value}
                  className={cn(
                    "flex items-start space-x-3 p-3 rounded-lg border transition-colors",
                    format === option.value
                      ? "border-gold ring-1 ring-gold/20 bg-gold/5"
                      : "border-border hover:bg-muted/50",
                  )}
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
