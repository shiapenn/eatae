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
import { generatePdfVisualStyles, getPatternSvg, getInlinePatternSvg, getInlineTextureSvg, PAGE_BORDER_MARGIN } from "@/lib/pdfVisualElements";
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

// Calculate dynamic preview scale based on container
function usePreviewScale(containerRef: React.RefObject<HTMLDivElement>) {
  const [scale, setScale] = useState(0.38);

  useEffect(() => {
    const updateScale = () => {
      if (!containerRef.current) return;
      const containerWidth = containerRef.current.clientWidth - 48; // Padding
      const containerHeight = containerRef.current.clientHeight - 80; // Header + padding

      const widthScale = containerWidth / A4_WIDTH;
      const heightScale = containerHeight / A4_HEIGHT;
      const newScale = Math.min(widthScale, heightScale, 0.5);

      setScale(Math.max(0.25, newScale));
    };

    updateScale();
    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, [containerRef]);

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
  const isChinese = input.language === "cn" || input.language === "bilingual";

  // Use primaryColor for borders and patterns (from colorPaletteId)
  const borderColor = template.primaryColor || template.accentColor;

  // Get visual styles from template using primaryColor
  const visualStyles = generatePdfVisualStyles(
    template.patternId as PatternId,
    template.textureId as TextureId,
    template.borderStyle as BorderId,
    borderColor,
    template.variant,
  );

  // Build background with pattern and texture overlays
  const patternBg = getPatternSvg(template.patternId as PatternId, borderColor, template.variant);
  const textureStyles = visualStyles.textureOverlay;

  // For preview only, we can use CSS backgrounds
  // For export, we'll use inline SVG elements (handled separately)
  const backgroundLayers = [template.background];
  if (patternBg) backgroundLayers.push(patternBg);
  if (textureStyles.backgroundImage && textureStyles.backgroundImage !== "none") {
    backgroundLayers.push(textureStyles.backgroundImage);
  }
  const backgroundStyle = backgroundLayers.join(", ");

  // Border positioning: consistent margin for both preview and export
  // Using 24px (PAGE_BORDER_MARGIN) converted to mm for preview: 24px ≈ 6.35mm at 96 DPI
  const borderMargin = forExport ? `${PAGE_BORDER_MARGIN}px` : `${PAGE_BORDER_MARGIN}px`;
  const contentPadding = forExport ? "48px" : "48px";

  // Page container style - border goes here (at page edge)
  const containerStyle = forExport
    ? {
        width: `${A4_WIDTH}px`,
        height: `${A4_HEIGHT}px`,
        background: template.background, // Only base gradient for export - patterns added as SVG
        color: template.textColor,
        padding: borderMargin,
        boxSizing: "border-box" as const,
        fontFamily: isChinese ? "'Noto Serif SC', 'Songti SC', serif" : "'Cormorant Garamond', Georgia, serif",
        position: "relative" as const,
        overflow: "hidden" as const,
      }
    : {
        width: `${A4_WIDTH}px`,
        height: `${A4_HEIGHT}px`,
        background: backgroundStyle, // Full background with patterns for preview
        color: template.textColor,
        padding: borderMargin,
        position: "relative" as const,
        overflow: "hidden" as const,
      };

  // Border frame wrapper - positioned at page margin
  const borderFrameStyle = {
    width: "100%",
    height: "100%",
    border: visualStyles.containerBorder.border,
    borderRadius: visualStyles.containerBorder.borderRadius,
    boxShadow: visualStyles.containerBorder.boxShadow,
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

  // Corner decoration styles
  const cornerSize = forExport ? 60 : 50;
  const cornerDecorations = visualStyles.cornerDecorations;

  return (
    <div style={containerStyle}>
      {/* Border frame at page edge */}
      <div style={borderFrameStyle}>
        {/* Corner decorations for cultural borders */}
        {cornerDecorations && (
          <>
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: `${cornerSize}px`,
                height: `${cornerSize}px`,
                backgroundImage: cornerDecorations.topLeft,
                backgroundSize: "contain",
                backgroundRepeat: "no-repeat",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                width: `${cornerSize}px`,
                height: `${cornerSize}px`,
                backgroundImage: cornerDecorations.topRight,
                backgroundSize: "contain",
                backgroundRepeat: "no-repeat",
              }}
            />
            <div
              style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                width: `${cornerSize}px`,
                height: `${cornerSize}px`,
                backgroundImage: cornerDecorations.bottomLeft,
                backgroundSize: "contain",
                backgroundRepeat: "no-repeat",
              }}
            />
            <div
              style={{
                position: "absolute",
                bottom: 0,
                right: 0,
                width: `${cornerSize}px`,
                height: `${cornerSize}px`,
                backgroundImage: cornerDecorations.bottomRight,
                backgroundSize: "contain",
                backgroundRepeat: "no-repeat",
              }}
            />
          </>
        )}

        {/* Content wrapper */}
        <div style={innerWrapperStyle}>
          {/* Header */}
          <header style={{ textAlign: "center", marginBottom: forExport ? "32px" : "2rem" }}>
            <p
              style={{
                color: template.accentColor,
                fontSize: forExport ? "12px" : "0.75rem",
                letterSpacing: "0.3em",
                textTransform: "uppercase",
                marginBottom: forExport ? "12px" : "0.75rem",
              }}
            >
              Carte Blanche
            </p>
            <h1
              style={{
                fontSize: forExport ? "32px" : "1.875rem",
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
                  fontSize: forExport ? "20px" : "1.125rem",
                  opacity: 0.7,
                  marginBottom: forExport ? "8px" : "0.5rem",
                }}
              >
                {menu.carteBlanche.phraseCn}
              </p>
            )}
            <p style={{ fontSize: forExport ? "20px" : "1.125rem", color: template.accentColor }}>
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
              padding: forExport ? "24px 0" : "1.5rem 0",
              marginBottom: forExport ? "24px" : "1.5rem",
              borderTop: `1px solid ${template.textColor}20`,
              borderBottom: `1px solid ${template.textColor}20`,
            }}
          >
            {menu.manifesto.map((line, i) => (
              <p
                key={i}
                style={{
                  fontStyle: "italic",
                  fontSize: forExport ? "14px" : "0.875rem",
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
                  paddingBottom: forExport ? "12px" : "0.75rem",
                  marginBottom: forExport ? "12px" : "0.75rem",
                  borderBottom: `1px dotted ${template.textColor}15`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    marginBottom: forExport ? "4px" : "0.25rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: forExport ? "12px" : "0.75rem" }}>
                    <span style={{ fontSize: forExport ? "28px" : "1.5rem", opacity: 0.2, fontWeight: 300 }}>
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3 style={{ fontSize: forExport ? "18px" : "1.125rem", fontWeight: 500 }}>
                        {input.language === "cn" && dish.nameCn ? dish.nameCn : dish.name}
                      </h3>
                      {input.language === "bilingual" && dish.nameCn && (
                        <p style={{ fontSize: forExport ? "14px" : "0.875rem", opacity: 0.6 }}>{dish.nameCn}</p>
                      )}
                    </div>
                  </div>
                  <span style={{ fontSize: forExport ? "16px" : "1rem", color: template.accentColor }}>
                    {currencySymbol}
                    {dish.cost}
                  </span>
                </div>
                <p
                  style={{
                    fontSize: forExport ? "12px" : "0.75rem",
                    opacity: 0.7,
                    marginLeft: forExport ? "40px" : "2.5rem",
                    lineHeight: 1.5,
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
              paddingTop: forExport ? "24px" : "1.5rem",
              borderTop: `1px solid ${template.textColor}20`,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: forExport ? "16px" : "1rem",
              }}
            >
              <span style={{ fontSize: forExport ? "14px" : "0.875rem", opacity: 0.7 }}>Total per person</span>
              <span style={{ fontSize: forExport ? "24px" : "1.25rem", fontWeight: 500 }}>
                {currencySymbol}
                {menu.totalCost}
              </span>
            </div>
            <p style={{ textAlign: "center", fontSize: forExport ? "12px" : "0.75rem", opacity: 0.5 }}>
              Generated by WhatEat {"\u2022"} {input.location} {"\u2022"}{" "}
              {new Date(input.date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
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
  const previewScale = usePreviewScale(previewContainerRef);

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

      // Corner decorations
      const cornerDecorations = visualStyles.cornerDecorations;
      const cornerSize = 60;

      // Generate corner decoration HTML
      const cornerDecorationsHtml = cornerDecorations
        ? `
          <div style="position: absolute; top: 0; left: 0; width: ${cornerSize}px; height: ${cornerSize}px; background-image: ${cornerDecorations.topLeft}; background-size: contain; background-repeat: no-repeat;"></div>
          <div style="position: absolute; top: 0; right: 0; width: ${cornerSize}px; height: ${cornerSize}px; background-image: ${cornerDecorations.topRight}; background-size: contain; background-repeat: no-repeat;"></div>
          <div style="position: absolute; bottom: 0; left: 0; width: ${cornerSize}px; height: ${cornerSize}px; background-image: ${cornerDecorations.bottomLeft}; background-size: contain; background-repeat: no-repeat;"></div>
          <div style="position: absolute; bottom: 0; right: 0; width: ${cornerSize}px; height: ${cornerSize}px; background-image: ${cornerDecorations.bottomRight}; background-size: contain; background-repeat: no-repeat;"></div>
        `
        : "";

      root.innerHTML = `
        <div style="width: ${A4_WIDTH}px; height: ${A4_HEIGHT}px; background: ${currentTemplate.background}; color: ${currentTemplate.textColor}; padding: ${PAGE_BORDER_MARGIN}px; box-sizing: border-box; font-family: ${fontSerif}; position: relative; overflow: hidden;">
          <!-- Inline SVG pattern overlay for html2canvas compatibility -->
          ${inlinePatternSvg}
          ${inlineTextureSvg}
          <!-- Border frame at page edge -->
          <div style="width: 100%; height: 100%; border: ${visualStyles.containerBorder.border}; border-radius: ${visualStyles.containerBorder.borderRadius}; box-shadow: ${visualStyles.containerBorder.boxShadow}; position: relative;">
            ${cornerDecorationsHtml}
            <!-- Content wrapper -->
            <div style="height: 100%; display: flex; flex-direction: column; padding: 48px; box-sizing: border-box;">
              <header style="text-align: center; margin-bottom: 32px;">
                <p style="color: ${currentTemplate.accentColor}; font-size: 12px; letter-spacing: 0.3em; text-transform: uppercase; margin-bottom: 12px; margin-top: 0; font-family: ${fontSerif};">
                  Carte Blanche
                </p>
                <h1 style="font-size: 32px; margin-bottom: 8px; font-weight: 500; line-height: 1.3; margin-top: 0; font-family: ${titleFont};">
                  ${titleText}
                </h1>
                ${
                  isBilingual && sanitizedPhraseCn
                    ? `
                  <p style="font-size: 20px; opacity: 0.7; margin-bottom: 8px; margin-top: 0; font-family: ${fontSerifCn};">${sanitizedPhraseCn}</p>
                `
                    : ""
                }
                <p style="font-size: 20px; color: ${currentTemplate.accentColor}; margin: 0;">
                  ${sanitizedSymbol}
                </p>
                ${culturalBadgeHtml}
              </header>

              <div style="text-align: center; padding: 24px 0; margin-bottom: 24px; border-top: 1px solid ${borderColor}; border-bottom: 1px solid ${borderColor};">
                ${sanitizedManifesto
                  .map(
                    (line, i) => `
                  <p style="font-style: italic; font-size: 14px; opacity: 0.8; margin: 0 0 ${i < sanitizedManifesto.length - 1 ? "4px" : "0"} 0; font-family: ${getFont(line, isChinese)};">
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
                  <div style="padding-bottom: 12px; margin-bottom: 12px; border-bottom: 1px dotted ${borderColorLight};">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                      <div style="display: flex; align-items: flex-start; gap: 12px;">
                        <span style="font-size: 28px; opacity: 0.2; font-weight: 300; font-family: ${fontSerif};">
                          ${String(index + 1).padStart(2, "0")}
                        </span>
                        <div>
                          <h3 style="font-size: 18px; font-weight: 500; margin: 0; font-family: ${dishNameFont};">
                            ${dishNameText}
                          </h3>
                          ${
                            isBilingual && sanitizedDishNameCn
                              ? `
                            <p style="font-size: 14px; opacity: 0.6; margin: 4px 0 0 0; font-family: ${fontSerifCn};">${sanitizedDishNameCn}</p>
                          `
                              : ""
                          }
                        </div>
                      </div>
                      <span style="font-size: 16px; color: ${currentTemplate.accentColor}; font-family: ${fontSerif};">
                        ${currencySymbol}${dish.cost}
                      </span>
                    </div>
                    <p style="font-size: 12px; opacity: 0.7; margin: 0 0 0 40px; line-height: 1.5; font-family: ${getFont(sanitizedDishIntro, isChinese)};">
                      ${sanitizedDishIntro}
                    </p>
                  </div>
                `;
                  })
                  .join("")}
              </div>

              <footer style="margin-top: auto; padding-top: 24px; border-top: 1px solid ${borderColor};">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                  <span style="font-size: 14px; opacity: 0.7; font-family: ${fontSerif};">Total per person</span>
                  <span style="font-size: 24px; font-weight: 500; font-family: ${fontSerif};">
                    ${currencySymbol}${menu.totalCost}
                  </span>
                </div>
                <p style="text-align: center; font-size: 12px; opacity: 0.5; margin: 0; font-family: ${fontSerif};">
                  Generated by WhatEat \u2022 ${sanitizedInputLocation} \u2022 ${new Date(input.date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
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
        // Scale 2 = 300 DPI for crisp, sharp text suitable for professional printing
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: null,
        width: A4_WIDTH,
        height: A4_HEIGHT,
      });

      // Clean up temp container immediately after canvas is created
      cleanupTempContainer(tempContainer);
      tempContainer = null;

      // Use JPEG with 95% quality for crisp text and sharp edges while reducing file size
      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      // Use JPEG format with MEDIUM compression (better quality than FAST)
      pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "MEDIUM");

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
      <DialogContent className="max-w-5xl h-[85vh] flex flex-col p-0 gap-0" aria-describedby="export-pdf-description">
        <DialogHeader className="px-6 py-4 border-b">
          <DialogTitle>{t.exportPdf?.title || "Export PDF"}</DialogTitle>
          <DialogDescription id="export-pdf-description">
            {t.exportPdf?.description || "Select a template and preview your menu before exporting as PDF."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 min-h-0">
          {/* Left: Template Selection */}
          <div className="w-64 border-r bg-muted/30 flex-shrink-0">
            <div className="p-4">
              <p className="text-sm font-medium mb-3">
                {isStandard
                  ? t.exportPdf?.chooseTemplate || "Choose a Template"
                  : `${input.atmosphereData?.name || "Seasonal"} ${t.exportPdf?.templates || "Templates"}`}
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

          {/* Right: Preview */}
          <div ref={previewContainerRef} className="flex-1 p-6 overflow-auto bg-muted/20">
            <p className="text-sm text-muted-foreground mb-4">{t.exportPdf?.preview || "Preview"} (A4)</p>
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

        <DialogFooter className="px-6 py-4 border-t flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button onClick={handleExport} disabled={isExporting}>
            {isExporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
            {t.common.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
