import { useState, useRef, useEffect, useCallback } from "react";
import { Download, Loader2 } from "lucide-react";
import DOMPurify from "dompurify";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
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
import { PdfTemplate, getTemplatesForAtmosphere, generateSafeFilename } from "@/lib/pdfTemplates";
import { generatePdfVisualStyles, getInlinePatternSvg, getInlineTextureSvg, PAGE_BORDER_MARGIN } from "@/lib/pdfVisualElements";
import type { PatternId } from "@/data/design-tokens/patterns";
import type { TextureId } from "@/data/design-tokens/textures";
import type { BorderId } from "@/data/design-tokens/borders";

// Sanitize text content to prevent XSS from AI-generated content
const sanitizeText = (text: string | undefined | null): string => {
  if (!text) return "";
  // Use DOMPurify with ALLOWED_TAGS as empty to strip all HTML, keeping only text
  return DOMPurify.sanitize(text, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
};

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
  persons: number;
  language: "en" | "cn" | "bilingual";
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
  onExportSuccess?: () => void;
}

// A4 dimensions at 96 DPI
const A4_WIDTH = 794;
const A4_HEIGHT = 1123;

// Dynamic sizing based on dish count for A4 single-page fit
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

function getDynamicSizing(dishCount: number, forExport: boolean): DynamicSizing {
  // Standard sizing for 4-6 dishes
  if (dishCount <= 6) {
    return {
      dishPadding: forExport ? "12px" : "0.75rem",
      dishMargin: forExport ? "12px" : "0.75rem",
      dishNumberSize: forExport ? "28px" : "1.5rem",
      dishNameSize: forExport ? "18px" : "1.125rem",
      dishNameCnSize: forExport ? "14px" : "0.875rem",
      dishCostSize: forExport ? "16px" : "1rem",
      dishIntroSize: forExport ? "12px" : "0.75rem",
      dishIntroMargin: forExport ? "40px" : "2.5rem",
      manifestoPadding: forExport ? "24px" : "1.5rem",
      manifestoMargin: forExport ? "24px" : "1.5rem",
      manifestoFontSize: forExport ? "14px" : "0.875rem",
      headerMargin: forExport ? "32px" : "2rem",
      titleSize: forExport ? "32px" : "1.875rem",
      subtitleSize: forExport ? "20px" : "1.125rem",
      footerPadding: forExport ? "24px" : "1.5rem",
    };
  }
  
  // Compact sizing for 7-9 dishes
  if (dishCount <= 9) {
    return {
      dishPadding: forExport ? "8px" : "0.5rem",
      dishMargin: forExport ? "8px" : "0.5rem",
      dishNumberSize: forExport ? "22px" : "1.25rem",
      dishNameSize: forExport ? "15px" : "0.9375rem",
      dishNameCnSize: forExport ? "12px" : "0.75rem",
      dishCostSize: forExport ? "14px" : "0.875rem",
      dishIntroSize: forExport ? "10px" : "0.625rem",
      dishIntroMargin: forExport ? "32px" : "2rem",
      manifestoPadding: forExport ? "16px" : "1rem",
      manifestoMargin: forExport ? "16px" : "1rem",
      manifestoFontSize: forExport ? "12px" : "0.75rem",
      headerMargin: forExport ? "24px" : "1.5rem",
      titleSize: forExport ? "28px" : "1.625rem",
      subtitleSize: forExport ? "16px" : "1rem",
      footerPadding: forExport ? "16px" : "1rem",
    };
  }
  
  // Ultra-compact sizing for 10-12 dishes
  return {
    dishPadding: forExport ? "6px" : "0.375rem",
    dishMargin: forExport ? "6px" : "0.375rem",
    dishNumberSize: forExport ? "18px" : "1rem",
    dishNameSize: forExport ? "13px" : "0.8125rem",
    dishNameCnSize: forExport ? "11px" : "0.6875rem",
    dishCostSize: forExport ? "12px" : "0.75rem",
    dishIntroSize: forExport ? "9px" : "0.5625rem",
    dishIntroMargin: forExport ? "26px" : "1.625rem",
    manifestoPadding: forExport ? "12px" : "0.75rem",
    manifestoMargin: forExport ? "12px" : "0.75rem",
    manifestoFontSize: forExport ? "11px" : "0.6875rem",
    headerMargin: forExport ? "16px" : "1rem",
    titleSize: forExport ? "24px" : "1.375rem",
    subtitleSize: forExport ? "14px" : "0.875rem",
    footerPadding: forExport ? "12px" : "0.75rem",
  };
}

// Calculate dynamic preview scale based on container
function usePreviewScale(containerRef: React.RefObject<HTMLDivElement>, isMobile: boolean) {
  const [scale, setScale] = useState(0.38);

  useEffect(() => {
    const updateScale = () => {
      if (!containerRef.current) return;
      const containerWidth = containerRef.current.clientWidth - (isMobile ? 32 : 48); // Less padding on mobile
      const containerHeight = containerRef.current.clientHeight - (isMobile ? 40 : 80); // Less header space on mobile

      const widthScale = containerWidth / A4_WIDTH;
      const heightScale = containerHeight / A4_HEIGHT;
      // Allow smaller scale on mobile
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

// Menu content component for both preview and export
function MenuContent({
  menu,
  input,
  currencySymbol,
  template,
  forExport = false,
}: {
  menu: MenuData;
  input: InputData;
  currencySymbol: string;
  template: PdfTemplate;
  forExport?: boolean;
}) {
  const { t } = useLanguage();
  const isChinese = input.language === "cn" || input.language === "bilingual";
  
  // Get dynamic sizing based on dish count
  const sizing = getDynamicSizing(menu.dishes.length, forExport);

  // Use primaryColor for patterns (from colorPaletteId)
  const borderColor = template.primaryColor || template.accentColor;

  // Get visual styles from template using primaryColor
  const visualStyles = generatePdfVisualStyles(
    template.patternId as PatternId,
    template.textureId as TextureId,
    template.borderStyle as BorderId,
    borderColor,
    template.variant,
  );

  // Generate inline SVGs for both preview and export (ensures consistency)
  const inlinePatternSvg = getInlinePatternSvg(
    template.patternId as PatternId,
    borderColor,
    template.variant,
    A4_WIDTH,
    A4_HEIGHT,
  );
  const inlineTextureSvg = getInlineTextureSvg(
    template.textureId as TextureId,
    template.variant,
    A4_WIDTH,
    A4_HEIGHT,
  );

  // Border positioning: consistent margin for both preview and export
  const borderMargin = `${PAGE_BORDER_MARGIN}px`;
  const contentPadding = "48px";

  // Page container style - no border, just background
  const containerStyle = {
    width: `${A4_WIDTH}px`,
    height: `${A4_HEIGHT}px`,
    background: template.background, // Base gradient only - patterns added as SVG overlays
    color: template.textColor,
    padding: borderMargin,
    boxSizing: "border-box" as const,
    fontFamily: isChinese ? "'Noto Serif SC', 'Songti SC', serif" : "'Cormorant Garamond', Georgia, serif",
    position: "relative" as const,
    overflow: "hidden" as const,
  };

  // No border frame - all borders disabled
  const borderFrameStyle = {
    width: "100%",
    height: "100%",
    border: "none",
    borderRadius: "0",
    boxShadow: "none",
    position: "relative" as const,
  };

  // Inner content wrapper - padding for text content
  const innerWrapperStyle = {
    height: "100%",
    display: "flex",
    flexDirection: "column" as const,
    fontFamily: isChinese ? "'Noto Serif SC', 'Songti SC', serif" : "'Cormorant Garamond', Georgia, serif",
    padding: contentPadding,
    boxSizing: "border-box" as const,
  };

  return (
    <div style={containerStyle}>
      {/* Inline SVG pattern and texture overlays - same for preview and export */}
      <div dangerouslySetInnerHTML={{ __html: inlinePatternSvg }} />
      <div dangerouslySetInnerHTML={{ __html: inlineTextureSvg }} />
      {/* Content frame - no border */}
      <div style={borderFrameStyle}>
        {/* No corner decorations - feature disabled */}

        {/* Content wrapper */}
        <div style={innerWrapperStyle}>
          {/* Header */}
          <header style={{ textAlign: "center", marginBottom: sizing.headerMargin }}>
            <p
              style={{
                color: template.accentColor,
                fontSize: forExport ? "12px" : "0.75rem",
              letterSpacing: "0.3em",
              textTransform: "uppercase",
              marginBottom: forExport ? "12px" : "0.75rem",
            }}
          >
            {isChinese ? "全权委托" : "Carte Blanche"}
            </p>
            <h1
              style={{
                fontSize: sizing.titleSize,
                marginBottom: forExport ? "8px" : "0.5rem",
                fontWeight: 500,
                lineHeight: 1.3,
              }}
            >
              {input.language === "cn" ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
            </h1>
            {input.language === "bilingual" && menu.carteBlanche.phraseCn && (
              <p
                style={{
                  fontSize: sizing.subtitleSize,
                  opacity: 0.7,
                  marginBottom: forExport ? "8px" : "0.5rem",
                }}
              >
                {menu.carteBlanche.phraseCn}
              </p>
            )}
            <p style={{ fontSize: sizing.subtitleSize, color: template.accentColor }}>
              {menu.carteBlanche.symbol}
            </p>
            {/* Season/Mood badge for cultural templates */}
            {template.moodName && template.seasonName && template.seasonName !== "Standard" && (
              <p
                style={{
                  fontSize: forExport ? "10px" : "0.625rem",
                  opacity: 0.5,
                  marginTop: forExport ? "8px" : "0.5rem",
                  letterSpacing: "0.15em",
                  textTransform: "uppercase",
                }}
              >
                {template.seasonName} · {template.moodName}
              </p>
            )}
          </header>

          {/* Manifesto */}
          <div
            style={{
              textAlign: "center",
              padding: `${sizing.manifestoPadding} 0`,
              marginBottom: sizing.manifestoMargin,
              borderTop: `1px solid ${template.textColor}20`,
              borderBottom: `1px solid ${template.textColor}20`,
            }}
          >
            {menu.manifesto.map((line, i) => (
              <p
                key={i}
                style={{
                  fontStyle: "italic",
                  fontSize: sizing.manifestoFontSize,
                  opacity: 0.8,
                  marginBottom: i < menu.manifesto.length - 1 ? (forExport ? "4px" : "0.25rem") : 0,
                }}
              >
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
                  paddingBottom: sizing.dishPadding,
                  marginBottom: sizing.dishMargin,
                  borderBottom: `1px dotted ${template.textColor}15`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    marginBottom: forExport ? "2px" : "0.125rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: forExport ? "8px" : "0.5rem" }}>
                    <span style={{ fontSize: sizing.dishNumberSize, opacity: 0.2, fontWeight: 300 }}>
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3 style={{ fontSize: sizing.dishNameSize, fontWeight: 500 }}>
                        {input.language === "cn" && dish.nameCn ? dish.nameCn : dish.name}
                      </h3>
                      {input.language === "bilingual" && dish.nameCn && (
                        <p style={{ fontSize: sizing.dishNameCnSize, opacity: 0.6 }}>{dish.nameCn}</p>
                      )}
                    </div>
                  </div>
                  <span style={{ fontSize: sizing.dishCostSize, color: template.accentColor }}>
                    {currencySymbol}
                    {dish.cost}
                  </span>
                </div>
                <p
                  style={{
                    fontSize: sizing.dishIntroSize,
                    opacity: 0.7,
                    marginLeft: sizing.dishIntroMargin,
                    lineHeight: 1.4,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical' as const,
                    overflow: 'hidden',
                  }}
                >
                  {dish.intro}
                </p>
              </div>
            ))}
          </div>

          {/* Footer */}
          <footer
            style={{
              marginTop: "auto",
              paddingTop: sizing.footerPadding,
              borderTop: `1px solid ${template.textColor}20`,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: forExport ? "8px" : "0.5rem",
              }}
            >
              <span style={{ fontSize: sizing.manifestoFontSize, opacity: 0.7 }}>
                {isChinese ? t.exportPdf.totalPerPerson : t.menuOutput.totalPerPerson}
              </span>
              <span style={{ fontSize: sizing.titleSize, fontWeight: 500 }}>
                {currencySymbol}
                {(menu.totalCost / input.persons).toFixed(2)}
              </span>
            </div>
            <p style={{ textAlign: "center", fontSize: sizing.dishIntroSize, opacity: 0.5 }}>
              {isChinese ? t.menuOutput.footerGenerated : t.menuOutput.footerGenerated} {"\u2022"} {input.location} {"\u2022"}{" "}
              {new Date(input.date).toLocaleDateString(isChinese ? "zh-CN" : "en-US", { month: "long", day: "numeric", year: "numeric" })}
            </p>
          </footer>
        </div>
      </div>
    </div>
  );
}

export function ExportPdfDialog({
  open,
  onOpenChange,
  menu,
  input,
  currencySymbol,
  onExportSuccess,
}: ExportPdfDialogProps) {
  const { t } = useLanguage();
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [isExporting, setIsExporting] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  
  // Check if mobile viewport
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

  // Reset selection when dialog opens
  useEffect(() => {
    if (open && templates.length > 0) {
      setSelectedTemplate(templates[0].id);
    }
  }, [open, templates.length]);

  const currentTemplate = templates.find((t) => t.id === selectedTemplate) || templates[0];

  // Cleanup helper for temp container - prevents memory leaks
  const cleanupTempContainer = useCallback((container: HTMLElement | null) => {
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }, []);

  const handleExport = async () => {
    if (!currentTemplate) return;

    setIsExporting(true);
    let tempContainer: HTMLDivElement | null = null;

    try {
      // Create a temporary container for full-size rendering
      tempContainer = document.createElement("div");
      tempContainer.style.position = "absolute";
      tempContainer.style.left = "-9999px";
      tempContainer.style.top = "0";
      document.body.appendChild(tempContainer);

      // Render the menu content at full size
      const root = document.createElement("div");
      tempContainer.appendChild(root);

      // Create the content directly with inline styles for PDF
      const isChinese = input.language === "cn";
      const isBilingual = input.language === "bilingual";

      // Font families
      const fontSerif = "'Cormorant Garamond', Georgia, serif";
      const fontSerifCn = "'Noto Serif SC', 'Songti SC', serif";

      // Helper to determine font based on text content
      const getFont = (text: string, preferChinese = false) => {
        if (isChinese || preferChinese) return fontSerifCn;
        // Check if text contains Chinese characters
        const hasChinese = /[\u4e00-\u9fff]/.test(text);
        return hasChinese ? fontSerifCn : fontSerif;
      };

      // Helper to convert hex color to rgba with opacity
      const hexToRgba = (hex: string, opacity: number) => {
        // Handle hsl colors from templates
        if (hex.startsWith("hsl")) {
          return hex.replace("hsl(", "hsla(").replace(")", `, ${opacity})`);
        }
        // Handle hex colors
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        if (result) {
          const r = parseInt(result[1], 16);
          const g = parseInt(result[2], 16);
          const b = parseInt(result[3], 16);
          return `rgba(${r}, ${g}, ${b}, ${opacity})`;
        }
        // Fallback - just return the color with opacity notation
        return `${hex}${Math.round(opacity * 255)
          .toString(16)
          .padStart(2, "0")}`;
      };

      // Use primaryColor for borders and patterns (from colorPaletteId)
      const primaryColorForBorder = currentTemplate.primaryColor || currentTemplate.accentColor;

      // Get visual styles using primaryColor
      const visualStyles = generatePdfVisualStyles(
        currentTemplate.patternId as PatternId,
        currentTemplate.textureId as TextureId,
        currentTemplate.borderStyle as BorderId,
        primaryColorForBorder,
        currentTemplate.variant,
      );

      // For PDF export, we use inline SVG elements instead of CSS background-image
      // because html2canvas doesn't properly render SVG data URIs in CSS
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

      // Border colors for content dividers
      const borderColor = hexToRgba(currentTemplate.textColor, 0.12);
      const borderColorLight = hexToRgba(currentTemplate.textColor, 0.08);

      // Main title font - sanitize AI-generated content
      const titleText = sanitizeText(
        isChinese && menu.carteBlanche.phraseCn ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase,
      );
      const titleFont = getFont(titleText, isChinese);

      // Sanitize all AI-generated content before rendering
      const sanitizedSymbol = sanitizeText(menu.carteBlanche.symbol);
      const sanitizedPhraseCn = sanitizeText(menu.carteBlanche.phraseCn);
      const sanitizedManifesto = menu.manifesto.map((line) => sanitizeText(line));
      const sanitizedInputLocation = sanitizeText(input.location);

      // Season/mood badge for cultural templates
      const showCulturalBadge =
        currentTemplate.moodName && currentTemplate.seasonName && currentTemplate.seasonName !== "Standard";
      const culturalBadgeHtml = showCulturalBadge
        ? `<p style="font-size: 10px; opacity: 0.5; margin-top: 8px; letter-spacing: 0.15em; text-transform: uppercase; margin-bottom: 0; font-family: ${fontSerif};">
            ${currentTemplate.seasonName} \u00B7 ${currentTemplate.moodName}
          </p>`
        : "";

      // No corner decorations - feature disabled
      
      // Get dynamic sizing for the PDF template based on dish count
      const pdfSizing = getDynamicSizing(menu.dishes.length, true);

      root.innerHTML = `
        <div style="width: ${A4_WIDTH}px; height: ${A4_HEIGHT}px; background: ${currentTemplate.background}; color: ${currentTemplate.textColor}; padding: ${PAGE_BORDER_MARGIN}px; box-sizing: border-box; font-family: ${fontSerif}; position: relative; overflow: hidden;">
          <!-- Inline SVG pattern overlay for html2canvas compatibility -->
          ${inlinePatternSvg}
          ${inlineTextureSvg}
          <!-- Content frame - no border -->
          <div style="width: 100%; height: 100%; border: none; position: relative;">
            <!-- No corner decorations - feature disabled -->
            <!-- Content wrapper -->
            <div style="height: 100%; display: flex; flex-direction: column; padding: 48px; box-sizing: border-box;">
              <header style="text-align: center; margin-bottom: ${pdfSizing.headerMargin};">
                <p style="color: ${currentTemplate.accentColor}; font-size: 12px; letter-spacing: 0.3em; text-transform: uppercase; margin-bottom: 12px; margin-top: 0; font-family: ${fontSerif};">
                  ${isChinese ? "全权委托" : "Carte Blanche"}
                </p>
                <h1 style="font-size: ${pdfSizing.titleSize}; margin-bottom: 8px; font-weight: 500; line-height: 1.3; margin-top: 0; font-family: ${titleFont};">
                  ${titleText}
                </h1>
                ${
                  isBilingual && sanitizedPhraseCn
                    ? `
                  <p style="font-size: ${pdfSizing.subtitleSize}; opacity: 0.7; margin-bottom: 8px; margin-top: 0; font-family: ${fontSerifCn};">${sanitizedPhraseCn}</p>
                `
                    : ""
                }
                <p style="font-size: ${pdfSizing.subtitleSize}; color: ${currentTemplate.accentColor}; margin: 0;">
                  ${sanitizedSymbol}
                </p>
                ${culturalBadgeHtml}
              </header>

              <div style="text-align: center; padding: ${pdfSizing.manifestoPadding} 0; margin-bottom: ${pdfSizing.manifestoMargin}; border-top: 1px solid ${borderColor}; border-bottom: 1px solid ${borderColor};">
                ${sanitizedManifesto
                  .map(
                    (line, i) => `
                  <p style="font-style: italic; font-size: ${pdfSizing.manifestoFontSize}; opacity: 0.8; margin: 0 0 ${i < sanitizedManifesto.length - 1 ? "4px" : "0"} 0; font-family: ${getFont(line, isChinese)};">
                    ${line}
                  </p>
                `,
                  )
                  .join("")}
              </div>

              <div style="flex: 1;">
                ${menu.dishes
                  .map((dish, index) => {
                    const sanitizedDishName = sanitizeText(dish.name);
                    const sanitizedDishNameCn = sanitizeText(dish.nameCn);
                    const sanitizedDishIntro = sanitizeText(dish.intro);
                    const dishNameText = isChinese && sanitizedDishNameCn ? sanitizedDishNameCn : sanitizedDishName;
                    const dishNameFont = getFont(dishNameText, isChinese);
                    return `
                  <div style="padding-bottom: ${pdfSizing.dishPadding}; margin-bottom: ${pdfSizing.dishMargin}; border-bottom: 1px dotted ${borderColorLight};">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 2px;">
                      <div style="display: flex; align-items: flex-start; gap: 8px;">
                        <span style="font-size: ${pdfSizing.dishNumberSize}; opacity: 0.2; font-weight: 300; font-family: ${fontSerif};">
                          ${String(index + 1).padStart(2, "0")}
                        </span>
                        <div>
                          <h3 style="font-size: ${pdfSizing.dishNameSize}; font-weight: 500; margin: 0; font-family: ${dishNameFont};">
                            ${dishNameText}
                          </h3>
                          ${
                            isBilingual && sanitizedDishNameCn
                              ? `
                            <p style="font-size: ${pdfSizing.dishNameCnSize}; opacity: 0.6; margin: 2px 0 0 0; font-family: ${fontSerifCn};">${sanitizedDishNameCn}</p>
                          `
                              : ""
                          }
                        </div>
                      </div>
                      <span style="font-size: ${pdfSizing.dishCostSize}; color: ${currentTemplate.accentColor}; font-family: ${fontSerif};">
                        ${currencySymbol}${dish.cost}
                      </span>
                    </div>
                    <p style="font-size: ${pdfSizing.dishIntroSize}; opacity: 0.7; margin: 0 0 0 ${pdfSizing.dishIntroMargin}; line-height: 1.4; font-family: ${getFont(sanitizedDishIntro, isChinese)}; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
                      ${sanitizedDishIntro}
                    </p>
                  </div>
                `;
                  })
                  .join("")}
              </div>

              <footer style="margin-top: auto; padding-top: ${pdfSizing.footerPadding}; border-top: 1px solid ${borderColor};">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <span style="font-size: ${pdfSizing.manifestoFontSize}; opacity: 0.7; font-family: ${isChinese ? fontSerifCn : fontSerif};">${t.menuOutput.totalPerPerson}</span>
                  <span style="font-size: ${pdfSizing.titleSize}; font-weight: 500; font-family: ${fontSerif};">
                    ${currencySymbol}${(menu.totalCost / input.persons).toFixed(2)}
                  </span>
                </div>
                <p style="text-align: center; font-size: ${pdfSizing.dishIntroSize}; opacity: 0.5; margin: 0; font-family: ${isChinese ? fontSerifCn : fontSerif};">
                  ${t.menuOutput.footerGenerated} \u2022 ${sanitizedInputLocation} \u2022 ${new Date(input.date).toLocaleDateString(isChinese ? "zh-CN" : "en-US", { month: "long", day: "numeric", year: "numeric" })}
                </p>
              </footer>
            </div>
          </div>
        </div>
      `;

      // Wait for fonts to load
      await document.fonts.ready;

      // Small delay to ensure rendering is complete
      await new Promise((resolve) => setTimeout(resolve, 100));

      // First, render without fixed height to measure actual content height
      const contentElement = root.firstElementChild as HTMLElement;
      const innerContent = contentElement.firstElementChild as HTMLElement;

      // Temporarily remove fixed height to measure natural content height
      contentElement.style.height = "auto";
      innerContent.style.height = "auto";

      // Measure the actual content height
      const naturalHeight = contentElement.scrollHeight;

      // Calculate scale factor if content overflows
      const scaleFactor = naturalHeight > A4_HEIGHT ? A4_HEIGHT / naturalHeight : 1;

      // Apply scaling to fit content on single page
      if (scaleFactor < 1) {
        contentElement.style.transform = `scale(${scaleFactor})`;
        contentElement.style.transformOrigin = "top left";
        contentElement.style.width = `${A4_WIDTH / scaleFactor}px`;
        contentElement.style.height = "auto";
      } else {
        contentElement.style.height = `${A4_HEIGHT}px`;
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

      // Clean up temp container immediately after canvas is created
      cleanupTempContainer(tempContainer);
      tempContainer = null;

      // Press Quality: JPEG at 98% quality for maximum sharpness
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

      // Generate safe filename
      const filename = generateSafeFilename(input.location, input.date, input.language);
      pdf.save(filename);

      // Notify parent of successful export for usage tracking
      onExportSuccess?.();

      onOpenChange(false);
    } catch (error) {
      console.error("PDF export failed:", error);
    } finally {
      // Ensure cleanup happens even on error
      cleanupTempContainer(tempContainer);
      setIsExporting(false);
    }
  };

  if (!currentTemplate) return null;

  // Calculate negative margin to compensate for scaled preview
  const previewMarginBottom = -(A4_HEIGHT * (1 - previewScale));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent 
        className={cn(
          "flex flex-col p-0 gap-0",
          // Responsive sizing
          "w-[95vw] max-w-5xl",
          "h-[90vh] md:h-[85vh]",
        )} 
        aria-describedby="export-pdf-description"
      >
        <DialogHeader className="px-4 md:px-6 py-3 md:py-4 border-b flex-shrink-0">
          <DialogTitle className="text-base md:text-lg">{t.exportPdf?.title || "Export PDF"}</DialogTitle>
          <DialogDescription id="export-pdf-description" className="text-xs md:text-sm">
            {t.exportPdf?.description || "Select a template and preview your menu before exporting as PDF."}
          </DialogDescription>
        </DialogHeader>

        {/* Main content area - stacked on mobile, side-by-side on desktop */}
        <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
          {/* Template Selection - horizontal scroll on mobile, vertical sidebar on desktop */}
          <div className={cn(
            "border-b md:border-b-0 md:border-r bg-muted/30 flex-shrink-0",
            "md:w-64"
          )}>
            <div className="p-3 md:p-4">
              <p className="text-xs md:text-sm font-medium mb-2 md:mb-3">
                {isStandard
                  ? t.exportPdf?.chooseTemplate || "Choose a Template"
                  : `${input.atmosphereData?.name || "Seasonal"} ${t.exportPdf?.templates || "Templates"}`}
              </p>
              
              {/* Mobile: Horizontal scroll */}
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
                            : "border-border hover:border-gold/50 hover:bg-muted/50",
                        )}
                      >
                        <div className="h-8 rounded-md mb-1.5 border" style={{ background: template.background }} />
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
              </div>
              
              {/* Desktop: Vertical scroll */}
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
                          : "border-border hover:border-gold/50 hover:bg-muted/50",
                      )}
                    >
                      <div className="h-12 rounded-md mb-2 border" style={{ background: template.background }} />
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

          {/* Preview Area */}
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

        <DialogFooter className="px-4 md:px-6 py-3 md:py-4 border-t flex-shrink-0 flex flex-row justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} size={isMobile ? "sm" : "default"}>
            {t.common.cancel}
          </Button>
          <Button onClick={handleExport} disabled={isExporting} size={isMobile ? "sm" : "default"}>
            {isExporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
            {isExporting ? (t.exportPdf?.exporting || "Exporting...") : (t.exportPdf?.export || "Export")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
