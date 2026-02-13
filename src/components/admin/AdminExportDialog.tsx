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
type ExportFormat = "pdf" | "json" | "jpg";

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
  { value: "jpg" as const, label: "JPG", description: "High-resolution image (3x)" },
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
 * Unicode icon replacements for html2canvas compatibility.
 * html2canvas cannot reliably position <img> tags or SVG data-URIs inside
 * table cells — they "float" to incorrect coordinates.
 * Plain Unicode text is rendered as part of the normal text flow, so it
 * always stays in the correct position.
 */
const UNICODE_ICONS = {
  warning: "⚠",
  clock: "⏱",
  users: "👤",
  chefHat: "🍽",
  lightbulb: "💡",
};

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

  /**
   * Export as high-resolution JPG (3x scale for print quality)
   * Uses the same rendering pipeline as the menu/dishes PDF but outputs a JPG directly.
   */
  const exportAsJpg = async () => {
    let tempContainer: HTMLDivElement | null = null;
    const isChinese = inputData.language === "cn";
    const isBilingual = inputData.language === "bilingual";
    const fontSerif = ENGLISH_FONT_FAMILY;
    const fontSerifCn = CHINESE_FONT_FAMILY;

    try {
      tempContainer = document.createElement("div");
      tempContainer.style.position = "fixed";
      tempContainer.style.left = "0";
      tempContainer.style.top = "0";
      tempContainer.style.opacity = "0";
      tempContainer.style.pointerEvents = "none";
      tempContainer.style.zIndex = "-9999";
      document.body.appendChild(tempContainer);

      const root = document.createElement("div");
      tempContainer.appendChild(root);

      if (!currentTemplate) throw new Error("No template selected");

      // JPG only supports Full Menu scope
      {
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
          return `${hex}${Math.round(opacity * 255).toString(16).padStart(2, "0")}`;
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
        const titleText = isChinese && menuData.carteBlanche.phraseCn ? menuData.carteBlanche.phraseCn : menuData.carteBlanche.phrase;
        const titleFont = getFont(titleText, isChinese);
        const showCulturalBadge = currentTemplate.moodName && currentTemplate.seasonName && currentTemplate.seasonName !== "Standard";
        const culturalBadgeHtml = showCulturalBadge
          ? `<p style="font-size: 10px; opacity: 0.5; margin-top: 8px; letter-spacing: 0.15em; text-transform: uppercase; margin-bottom: 0; font-family: ${fontSerif};">${currentTemplate.seasonName} · ${currentTemplate.moodName}</p>`
          : "";
        const currencySymbol = inputData.currency || "$";
        const sizing = getDynamicSizing(menuData.dishes.length);

        root.innerHTML = `
          <div style="width: ${A4_WIDTH}px; height: ${A4_HEIGHT}px; background: ${currentTemplate.background}; color: ${currentTemplate.textColor}; padding: ${PAGE_BORDER_MARGIN}px; box-sizing: border-box; font-family: ${fontSerif}; position: relative; overflow: hidden;">
            ${inlinePatternSvg}
            ${inlineTextureSvg}
            <div style="width: 100%; height: 100%; border: none; position: relative;">
              <div style="height: 100%; display: flex; flex-direction: column; padding: 48px; box-sizing: border-box;">
                <header style="text-align: center; margin-bottom: ${sizing.headerMargin};">
                  <p style="color: ${currentTemplate.accentColor}; font-size: 12px; letter-spacing: 0.3em; text-transform: uppercase; margin-bottom: 12px; margin-top: 0; font-family: ${fontSerif};">${isChinese ? "全权委托" : "Carte Blanche"}</p>
                  <h1 style="font-size: ${sizing.titleSize}; margin-bottom: 8px; font-weight: 500; line-height: 1.3; margin-top: 0; font-family: ${titleFont};">${titleText}</h1>
                  ${isBilingual && menuData.carteBlanche.phraseCn ? `<p style="font-size: ${sizing.subtitleSize}; opacity: 0.7; margin-bottom: 8px; margin-top: 0; font-family: ${fontSerifCn};">${menuData.carteBlanche.phraseCn}</p>` : ""}
                  <p style="font-size: ${sizing.subtitleSize}; color: ${currentTemplate.accentColor}; margin: 0;">${menuData.carteBlanche.symbol}</p>
                  ${culturalBadgeHtml}
                </header>
                <div style="text-align: center; padding: ${sizing.manifestoPadding} 0; margin-bottom: ${sizing.manifestoMargin}; border-top: 1px solid ${borderColor}; border-bottom: 1px solid ${borderColor};">
                  ${menuData.manifesto.map((line, i) => `<p style="font-style: italic; font-size: ${sizing.manifestoFontSize}; opacity: 0.8; margin: 0 0 ${i < menuData.manifesto.length - 1 ? "4px" : "0"} 0; font-family: ${getFont(line, isChinese)};">${line}</p>`).join("")}
                </div>
                <div style="flex: 1;">
                  ${menuData.dishes.map((dish, index) => {
                    const dishNameText = isChinese && dish.nameCn ? dish.nameCn : dish.name;
                    const dishNameFont = getFont(dishNameText, isChinese);
                    return `<div style="padding-bottom: ${sizing.dishPadding}; margin-bottom: ${sizing.dishMargin}; border-bottom: 1px dotted ${borderColorLight};">
                      <table style="width: 100%; border-collapse: collapse; margin-bottom: 2px;"><tbody><tr>
                        <td style="width: ${sizing.dishIntroMargin}; vertical-align: top;"><span style="font-size: ${sizing.dishNumberSize}; opacity: 0.2; font-weight: 300; font-family: ${fontSerif};">${String(index + 1).padStart(2, "0")}</span></td>
                        <td style="vertical-align: top;"><span style="font-size: ${sizing.dishNameSize}; font-weight: 500; font-family: ${dishNameFont};">${dishNameText}</span>${isBilingual && dish.nameCn ? `<br/><span style="font-size: ${sizing.dishNameCnSize}; opacity: 0.6; font-family: ${fontSerifCn};">${dish.nameCn}</span>` : ""}</td>
                        <td style="vertical-align: top; text-align: right; white-space: nowrap;"><span style="font-size: ${sizing.dishCostSize}; color: ${currentTemplate.accentColor}; font-family: ${fontSerif};">${currencySymbol}${dish.cost}</span></td>
                      </tr></tbody></table>
                      <p style="font-size: ${sizing.dishIntroSize}; opacity: 0.7; margin: 0 0 0 ${sizing.dishIntroMargin}; line-height: 1.4; font-family: ${getFont(dish.intro, isChinese)};">${dish.intro}</p>
                    </div>`;
                  }).join("")}
                </div>
                <div style="margin-top: auto; padding-top: ${sizing.footerPadding}; border-top: 1px solid ${borderColor};">
                  <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;"><tbody><tr>
                    <td style="vertical-align: middle; font-size: ${sizing.manifestoFontSize}; opacity: 0.7; font-family: ${isChinese ? fontSerifCn : fontSerif};">Total per person</td>
                    <td style="vertical-align: middle; text-align: right; font-size: ${sizing.titleSize}; font-weight: 500; font-family: ${fontSerif};">${currencySymbol}${(menuData.totalCost / inputData.persons).toFixed(2)}</td>
                  </tr></tbody></table>
                  <p style="text-align: center; font-size: ${sizing.dishIntroSize}; opacity: 0.5; margin: 0; font-family: ${isChinese ? fontSerifCn : fontSerif};">
                    Generated by Chef Yin \u2022 ${inputData.location} \u2022 ${new Date(inputData.date).toLocaleDateString(isChinese ? "zh-CN" : "en-US", { month: "long", day: "numeric", year: "numeric" })}
                  </p>
                </div>
              </div>
            </div>
          </div>
        `;
      }

      await document.fonts.ready;
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Check for content overflow and apply scaling if needed
      const jpgContentElement = root.firstElementChild as HTMLElement;
      jpgContentElement.style.height = "auto";
      const jpgNaturalHeight = jpgContentElement.scrollHeight;

      if (jpgNaturalHeight > A4_HEIGHT) {
        const jpgScaleFactor = A4_HEIGHT / jpgNaturalHeight;
        jpgContentElement.style.transform = `scale(${jpgScaleFactor})`;
        jpgContentElement.style.transformOrigin = "top left";
        jpgContentElement.style.width = `${A4_WIDTH / jpgScaleFactor}px`;
      } else {
        jpgContentElement.style.height = `${A4_HEIGHT}px`;
      }

      const canvas = await html2canvas(root.firstElementChild as HTMLElement, {
        scale: 3,
        useCORS: true,
        logging: false,
        backgroundColor: null,
        width: A4_WIDTH,
        height: A4_HEIGHT,
      });

      const jpgDataUrl = canvas.toDataURL("image/jpeg", 0.95);
      const link = document.createElement("a");
      link.href = jpgDataUrl;
      link.download = `eatae-${scope}-${menuId.slice(0, 8)}.jpg`;
      link.click();
    } finally {
      cleanupTempContainer(tempContainer);
    }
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
      tempContainer.style.position = "fixed";
      tempContainer.style.left = "0";
      tempContainer.style.top = "0";
      tempContainer.style.opacity = "0";
      tempContainer.style.pointerEvents = "none";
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
                    ? `<p style="font-size: ${sizing.subtitleSize}; opacity: 0.7; margin-bottom: 8px; margin-top: 0; font-family: ${fontSerifCn};">${menuData.carteBlanche.phraseCn}</p>`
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
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 2px;">
                      <tbody>
                        <tr>
                          <td style="width: ${sizing.dishIntroMargin}; vertical-align: top;">
                            <span style="font-size: ${sizing.dishNumberSize}; opacity: 0.2; font-weight: 300; font-family: ${fontSerif};">
                              ${String(index + 1).padStart(2, "0")}
                            </span>
                          </td>
                          <td style="vertical-align: top;">
                            <span style="font-size: ${sizing.dishNameSize}; font-weight: 500; font-family: ${dishNameFont};">
                              ${dishNameText}
                            </span>
                            ${
                              isBilingual && dish.nameCn
                                ? `<br/><span style="font-size: ${sizing.dishNameCnSize}; opacity: 0.6; font-family: ${fontSerifCn};">${dish.nameCn}</span>`
                                : ""
                            }
                          </td>
                          <td style="vertical-align: top; text-align: right; white-space: nowrap;">
                            <span style="font-size: ${sizing.dishCostSize}; color: ${currentTemplate.accentColor}; font-family: ${fontSerif};">
                              ${currencySymbol}${dish.cost}
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <p style="font-size: ${sizing.dishIntroSize}; opacity: 0.7; margin: 0 0 0 ${sizing.dishIntroMargin}; line-height: 1.4; font-family: ${getFont(dish.intro, isChinese)};">
                      ${dish.intro}
                    </p>
                  </div>
                `;
                  })
                  .join("")}
              </div>

              <div style="margin-top: auto; padding-top: ${sizing.footerPadding}; border-top: 1px solid ${borderColor};">
                <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
                  <tbody>
                    <tr>
                      <td style="vertical-align: middle; font-size: ${sizing.manifestoFontSize}; opacity: 0.7; font-family: ${isChinese ? fontSerifCn : fontSerif};">Total per person</td>
                      <td style="vertical-align: middle; text-align: right; font-size: ${sizing.titleSize}; font-weight: 500; font-family: ${fontSerif};">
                       ${currencySymbol}${(menuData.totalCost / inputData.persons).toFixed(2)}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p style="text-align: center; font-size: ${sizing.dishIntroSize}; opacity: 0.5; margin: 0; font-family: ${isChinese ? fontSerifCn : fontSerif};">
                  Generated by Chef Yin \u2022 ${inputData.location} \u2022 ${new Date(inputData.date).toLocaleDateString(isChinese ? "zh-CN" : "en-US", { month: "long", day: "numeric", year: "numeric" })}
                </p>
              </div>
            </div>
          </div>
        </div>
      `;

      await document.fonts.ready;
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Check for content overflow and apply scaling if needed
      const menuContentElement = root.firstElementChild as HTMLElement;
      menuContentElement.style.height = "auto";
      const menuNaturalHeight = menuContentElement.scrollHeight;

      if (menuNaturalHeight > A4_HEIGHT) {
        const menuScaleFactor = A4_HEIGHT / menuNaturalHeight;
        menuContentElement.style.transform = `scale(${menuScaleFactor})`;
        menuContentElement.style.transformOrigin = "top left";
        menuContentElement.style.width = `${A4_WIDTH / menuScaleFactor}px`;
      } else {
        menuContentElement.style.height = `${A4_HEIGHT}px`;
      }

      const canvas = await html2canvas(root.firstElementChild as HTMLElement, {
        // Press Quality: 4x scale = ~384 DPI for professional print output
        scale: 4,
        useCORS: true,
        logging: false,
        backgroundColor: null,
        width: A4_WIDTH,
        height: A4_HEIGHT,
      });

      cleanupTempContainer(tempContainer);
      tempContainer = null;

      const imgData = canvas.toDataURL("image/jpeg", 0.98);
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      // Press Quality: SLOW compression for maximum fidelity
      pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "SLOW");

      const filename = generateSafeFilename(inputData.location, inputData.date, inputData.language);
      pdf.save(filename);
    } finally {
      cleanupTempContainer(tempContainer);
    }
  };

  /**
   * Export Individual Dishes PDF with full recipe content
   * Matches the RecipeModal view: safety banner, cook time, servings, intro, ingredients, steps, tips, provenance
   *
   * CHANGELOG v3 (final):
   * - ALL layouts are now pure HTML <table> — zero flexbox, zero inline-block, zero CSS circles
   * - Bullets use text characters "•" instead of styled <div> circles
   * - Step numbers use plain text in a table cell with background color, no border-radius tricks
   * - Intro line uses a cell left-border instead of a separate <div> bar
   * - Icons use <img> data-URIs inside fixed-width <td> cells
   * - html2canvas renders tables with pixel-perfect fidelity
   */
  const exportDishesPdf = async () => {
    let tempContainer: HTMLDivElement | null = null;
    const isChinese = inputData.language === "cn";
    const isBilingual = inputData.language === "bilingual";

    try {
      tempContainer = document.createElement("div");
      // CRITICAL: Use fixed positioning at origin with opacity 0 instead of left: -9999px.
      // html2canvas computes element coordinates relative to the viewport.
      // Offscreen elements (left: -9999px) get miscalculated positions causing icons/elements to "float".
      tempContainer.style.position = "fixed";
      tempContainer.style.left = "0";
      tempContainer.style.top = "0";
      tempContainer.style.opacity = "0";
      tempContainer.style.pointerEvents = "none";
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

        // --- Ingredients: flat two-column table, text bullet "•" ---
        const rawIngredients = dish.recipe?.ingredients
          ? (Array.isArray(dish.recipe.ingredients)
              ? dish.recipe.ingredients
              : Object.entries(dish.recipe.ingredients).map(([name, qty]) => `${qty} ${name}`))
          : [];

        let ingredientsTableRows = "";
        for (let r = 0; r < rawIngredients.length; r += 2) {
          const left = rawIngredients[r];
          const right = rawIngredients[r + 1];
          ingredientsTableRows += `
            <tr>
              <td style="width: 18px; vertical-align: middle; padding: 4px 4px 4px 0; font-size: 10px; line-height: 1.4;">🔸</td>
              <td style="vertical-align: middle; padding: 4px 16px 4px 0; font-size: 12px; color: #57534E; line-height: 1.4; font-family: ${getFontFamily(String(left), isChinese)};">${String(left)}</td>
              ${right != null ? `
                <td style="width: 18px; vertical-align: middle; padding: 4px 4px 4px 0; font-size: 10px; line-height: 1.4;">🔸</td>
                <td style="vertical-align: middle; padding: 4px 0; font-size: 12px; color: #57534E; line-height: 1.4; font-family: ${getFontFamily(String(right), isChinese)};">${String(right)}</td>
              ` : `<td></td><td></td>`}
            </tr>`;
        }

        const ingredientsHtml = rawIngredients.length > 0 ? `
          <table style="width: 100%; border-collapse: collapse;">
            <tbody>${ingredientsTableRows}</tbody>
          </table>` : "";

        // --- Steps: FLAT single table for ALL steps (no nested tables) ---
        const stepsHtml = dish.recipe?.steps
          ? `<table style="width: 100%; border-collapse: collapse;">
              <tbody>
                ${dish.recipe.steps.map((step, idx) => {
                  const numEmojis = ['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟'];
                  const numIcon = idx < numEmojis.length ? numEmojis[idx] : `${idx + 1}.`;
                  return `
                  <tr>
                    <td style="width: 26px; vertical-align: middle; padding: 2px 8px 10px 0; font-size: 13px; line-height: 1.6;">
                      ${numIcon}
                    </td>
                    <td style="vertical-align: middle; padding: 2px 0 10px 0; font-size: 12px; color: #57534E; line-height: 1.6; font-family: ${getFontFamily(step, isChinese)};">
                      ${step}
                    </td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>`
          : "";

        // --- Tips: Unicode icon, no <img>, no nested table ---
        const tipsHtml = dish.recipe?.tips
          ? `
            <div style="background: rgba(184,134,11,0.04); padding: 10px 14px; margin-top: 20px;">
              <table style="border-collapse: collapse; margin-bottom: 4px;">
                <tbody>
                  <tr>
                    <td style="width: 20px; vertical-align: middle; padding-right: 6px; font-size: 13px;">${UNICODE_ICONS.lightbulb}</td>
                    <td style="vertical-align: middle;">
                      <span style="font-size: 11px; font-weight: 600; color: #92400E; letter-spacing: 0.05em; text-transform: uppercase; font-family: ${englishFontFamily};">Chef's Tips</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <p style="font-size: 11px; color: #57534E; margin: 0; line-height: 1.6; font-family: ${getFontFamily(dish.recipe.tips, isChinese)};">
                ${dish.recipe.tips}
              </p>
            </div>`
          : "";

        // --- Provenance: flat table rows ---
        const provRows = [
          dish.harvestCoords && `<tr><td style="width: 18px; color: #92400E; vertical-align: middle; padding: 2px 6px 2px 0; font-size: 10px;">◉</td><td style="vertical-align: middle; padding: 2px 0; font-size: 10px; color: #78716C;">Origin: ${dish.harvestCoords}</td></tr>`,
          dish.harvestTime && `<tr><td style="width: 18px; color: #92400E; vertical-align: middle; padding: 2px 6px 2px 0; font-size: 10px;">◉</td><td style="vertical-align: middle; padding: 2px 0; font-size: 10px; color: #78716C;">Season: ${dish.harvestTime}</td></tr>`,
          dish.flavorMolecule && `<tr><td style="width: 18px; color: #92400E; vertical-align: middle; padding: 2px 6px 2px 0; font-size: 10px;">◉</td><td style="vertical-align: middle; padding: 2px 0; font-size: 10px; color: #78716C;">Key: ${dish.flavorMolecule}</td></tr>`,
        ].filter(Boolean);

        const provenanceHtml = provRows.length > 0
          ? `<div style="border-top: 1px solid rgba(120,113,108,0.1); padding-top: 16px; margin-top: 16px;">
              <p style="font-size: 10px; font-weight: 600; color: #92400E; text-transform: uppercase; letter-spacing: 0.15em; margin-bottom: 10px; font-family: ${englishFontFamily};">Provenance</p>
              <table style="border-collapse: collapse;"><tbody>${provRows.join("")}</tbody></table>
            </div>`
          : "";

        // --- Cook time + servings: FLAT single-row table, Unicode icons, NO nested tables ---
        const metaItems: string[] = [];
        if (dish.recipe?.cookingTime) {
          metaItems.push(`<td style="vertical-align: middle; padding-right: 4px; font-size: 12px; color: #92400E;">${UNICODE_ICONS.clock}</td><td style="vertical-align: middle; padding-right: 24px; font-size: 12px; color: #78716C; font-family: ${getFontFamily(dish.recipe.cookingTime, isChinese)};">${dish.recipe.cookingTime}</td>`);
        }
        if (dish.recipe?.servings) {
          metaItems.push(`<td style="vertical-align: middle; padding-right: 4px; font-size: 12px; color: #92400E;">${UNICODE_ICONS.users}</td><td style="vertical-align: middle; font-size: 12px; color: #78716C; font-family: ${getFontFamily(String(dish.recipe.servings), isChinese)};">${dish.recipe.servings}</td>`);
        }

        const metaHtml = metaItems.length > 0
          ? `<table style="border-collapse: collapse; margin-bottom: 20px;"><tbody><tr>${metaItems.join("")}</tr></tbody></table>`
          : "";

        root.innerHTML = `
          <div style="width: ${A4_WIDTH}px; min-height: ${A4_HEIGHT}px; background: linear-gradient(180deg, hsl(42, 20%, 97%) 0%, hsl(40, 16%, 95%) 100%); color: #44403C; padding: 48px; box-sizing: border-box; font-family: ${englishFontFamily};">
            <div style="text-align: center; margin-bottom: 24px;">
              <p style="font-size: 10px; color: #A8A29E; margin-bottom: 8px; letter-spacing: 0.05em;">
                Dish ${i + 1} of ${menuData.dishes.length}
              </p>
              <h1 style="font-size: 26px; font-weight: 500; margin: 0 0 8px 0; color: #292524; font-family: ${fontFamily};">
                ${dish.name}${isBilingual && dish.nameCn ? `, ${dish.nameCn}` : ""}
              </h1>
              ${
                !isBilingual && dish.nameCn && isChinese
                  ? ""
                  : dish.nameCn && !isBilingual
                    ? `<p style="font-size: 18px; color: #78716C; margin: 0; font-family: ${chineseFontFamily};">${dish.nameCn}</p>`
                    : ""
              }
            </div>

            <!-- Safety Banner: Unicode icon, flat table -->
            <div style="background: rgba(251,191,36,0.06); border: 1px solid rgba(251,191,36,0.2); padding: 10px 14px; margin-bottom: 24px;">
              <table style="width: 100%; border-collapse: collapse;">
                <tbody>
                  <tr>
                    <td style="width: 22px; vertical-align: middle; padding-right: 8px; font-size: 14px; color: #D97706;">${UNICODE_ICONS.warning}</td>
                    <td style="vertical-align: middle;">
                      <p style="font-size: 11px; font-weight: 600; color: #92400E; margin: 0 0 3px 0; letter-spacing: 0.03em; font-family: ${englishFontFamily};">Safety First</p>
                      <p style="font-size: 10px; color: #78716C; margin: 0; line-height: 1.5; font-family: ${englishFontFamily};">
                        AI-generated recipes require verification. Consult food safety guidelines and use a thermometer for proteins. Allergen warnings may not be comprehensive.
                      </p>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            ${metaHtml}

            <!-- Intro -->
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
              <tbody>
                <tr>
                  <td style="width: 22px; vertical-align: middle; padding-right: 6px; font-size: 13px;">📝</td>
                  <td style="vertical-align: middle;">
                    <p style="font-style: italic; color: #78716C; margin: 0; font-size: 12px; line-height: 1.6; font-family: ${getFontFamily(dish.intro, isChinese)};">
                      ${dish.intro}
                    </p>
                  </td>
                </tr>
              </tbody>
            </table>

            ${
              rawIngredients.length > 0
                ? `
              <div style="margin-bottom: 24px;">
                <table style="border-collapse: collapse; margin-bottom: 12px;">
                  <tbody>
                    <tr>
                      <td style="width: 22px; vertical-align: middle; padding-right: 6px; font-size: 14px; color: #92400E;">${UNICODE_ICONS.chefHat}</td>
                      <td style="vertical-align: middle;">
                        <span style="font-size: 15px; font-weight: 500; color: #44403C; font-family: ${englishFontFamily};">Ingredients</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
                ${ingredientsHtml}
              </div>`
                : ""
            }

            ${
              dish.recipe?.steps
                ? `
              <div style="margin-bottom: 16px;">
                <p style="font-size: 15px; font-weight: 500; color: #44403C; margin: 0 0 12px 0; font-family: ${englishFontFamily};">Instructions</p>
                ${stepsHtml}
              </div>`
                : ""
            }

            ${tipsHtml}

            ${provenanceHtml}

            <div style="padding-top: 24px; text-align: center;">
              <p style="font-size: 10px; color: #B0B0B0; font-family: ${englishFontFamily};">Generated by Chef Yin</p>
            </div>
          </div>
        `;

        await document.fonts.ready;
        await new Promise((resolve) => setTimeout(resolve, 100));

        const canvas = await html2canvas(root.firstElementChild as HTMLElement, {
          // Press Quality: 4x scale = ~384 DPI
          scale: 4,
          useCORS: true,
          logging: false,
          backgroundColor: null,
        });

        const imgData = canvas.toDataURL("image/jpeg", 0.98);
        // Press Quality: SLOW compression for maximum fidelity
        pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "SLOW");
      }

      cleanupTempContainer(tempContainer);
      tempContainer = null;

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
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <RadioGroupItem value={option.value} id={`scope-${option.value}`} className="mt-0.5" disabled={isDisabled} />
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
                  {option.value === "menu" && scope === "menu" && showTemplates && (format === "pdf" || format === "jpg") && (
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
              );
              })}
            </RadioGroup>
          </div>

          {/* Format Selection */}
          <div className="space-y-3">
            <Label className="text-sm font-medium">Format</Label>
    <RadioGroup value={format} onValueChange={(v) => {
                const newFormat = v as ExportFormat;
                setFormat(newFormat);
                // JPG only supports Full Menu
                if (newFormat === "jpg" && scope !== "menu") {
                  setScope("menu");
                  setShowTemplates(true);
                }
              }} className="space-y-2">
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
