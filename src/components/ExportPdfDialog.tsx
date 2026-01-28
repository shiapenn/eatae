import { useState, useRef, useEffect, useMemo } from "react";
import { Download, Loader2, Sparkles } from "lucide-react";
import DOMPurify from "dompurify";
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
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { loadExternalScript } from "@/lib/loadExternalScript";
import { useLanguage } from "@/i18n/LanguageContext";
import { WebMotionLayer } from "@/components/atmosphere/WebMotionLayer";
import { getSymbolSvg } from "@/components/atmosphere/MotifLibrary";
import { getPatternByType, svgToDataUrl, generateTexture } from "@/lib/atmospherePatterns";
import type { VisualIdentityData } from "@/types/menu";
import { VISUAL_IDENTITY_MAP, type VisualIdentity } from "@/data/lunisolarCalendar";

// Sanitize text content to prevent XSS from AI-generated content
const sanitizeText = (text: string | undefined | null): string => {
  if (!text) return "";
  // Use DOMPurify with ALLOWED_TAGS as empty to strip all HTML, keeping only text
  return DOMPurify.sanitize(text, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
};

declare global {
  interface Window {
    html2canvas?: (element: HTMLElement, options?: any) => Promise<HTMLCanvasElement>;
    jspdf?: { jsPDF: new (options: any) => any };
  }
}

// Enhanced PdfTemplate interface with optional atmosphere enhancements
interface PdfTemplate {
  id: string;
  name: string;
  background: string;
  textColor: string;
  accentColor: string;
  atmosphere?: {
    texture?: { pattern: string; opacity: number; blendMode: string };
    backgroundPattern?: { svg: string; opacity: number };
    symbols: Array<{
      svg: string;
      position: { x: string; y: string };
      size: number;
      opacity: number;
      rotation: number;
    }>;
    border?: { svg: string; width: number; color: string };
  };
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
  language: "en" | "cn" | "bilingual";
  atmosphere?: string;
  atmosphereData?: {
    colorAccent?: string;
    name?: string;
    visualIdentity?: VisualIdentityData;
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

// Standard templates (7 options) - Cohesive warm/neutral palette
const STANDARD_TEMPLATES: PdfTemplate[] = [
  {
    id: "classic-ivory",
    name: "Classic Ivory",
    background: "linear-gradient(180deg, #faf8f5 0%, #f5f0e8 100%)",
    textColor: "#2b2b2b",
    accentColor: "#b8975b",
  },
  {
    id: "warm-parchment",
    name: "Warm Parchment",
    background: "linear-gradient(180deg, #f9f6f0 0%, #efe8dc 100%)",
    textColor: "#3d3429",
    accentColor: "#9a7b4f",
  },
  {
    id: "soft-stone",
    name: "Soft Stone",
    background: "linear-gradient(180deg, #f5f4f2 0%, #e8e6e2 100%)",
    textColor: "#3a3836",
    accentColor: "#7d7368",
  },
  {
    id: "evening-charcoal",
    name: "Evening Charcoal",
    background: "linear-gradient(180deg, #2d2d2d 0%, #1f1f1f 100%)",
    textColor: "#f0ebe6",
    accentColor: "#c9a87c",
  },
  {
    id: "midnight-ink",
    name: "Midnight Ink",
    background: "linear-gradient(180deg, #1a1a1f 0%, #12121a 100%)",
    textColor: "#e8e6e2",
    accentColor: "#a89070",
  },
  {
    id: "dusty-sage",
    name: "Dusty Sage",
    background: "linear-gradient(180deg, #f4f6f3 0%, #e5ebe2 100%)",
    textColor: "#3a3d38",
    accentColor: "#6b7c5e",
  },
  {
    id: "warm-blush",
    name: "Warm Blush",
    background: "linear-gradient(180deg, #faf7f5 0%, #f2ebe6 100%)",
    textColor: "#3d3835",
    accentColor: "#a67c6d",
  },
];

// Position mapping for symbols
const positionMap: Record<string, { x: string; y: string }> = {
  header: { x: "50%", y: "5%" },
  footer: { x: "50%", y: "95%" },
  "corner-tl": { x: "5%", y: "5%" },
  "corner-tr": { x: "95%", y: "5%" },
  "corner-bl": { x: "5%", y: "95%" },
  "corner-br": { x: "95%", y: "95%" },
  watermark: { x: "50%", y: "50%" },
  "margin-left": { x: "3%", y: "50%" },
  "margin-right": { x: "97%", y: "50%" },
};

// Size mapping for symbols
const sizeMap: Record<string, number> = {
  small: 30,
  medium: 50,
  large: 80,
};

// Season-based color adjustments
const seasonColorAdjustments: Record<string, { hueShift: number; satBoost: number; lightBoost: number }> = {
  spring: { hueShift: 0, satBoost: 10, lightBoost: 5 },
  summer: { hueShift: 0, satBoost: 15, lightBoost: 0 },
  autumn: { hueShift: 10, satBoost: -5, lightBoost: -5 },
  winter: { hueShift: -10, satBoost: -10, lightBoost: 10 },
};

// Mood-based template names and styles
const moodTemplateStyles: Record<string, { name: string; bgLightness: number; textSaturation: number }> = {
  festive: { name: "Festive Glow", bgLightness: 95, textSaturation: 25 },
  joyful: { name: "Joyful Warmth", bgLightness: 96, textSaturation: 20 },
  warm: { name: "Warm Embrace", bgLightness: 94, textSaturation: 22 },
  romantic: { name: "Romantic Haze", bgLightness: 95, textSaturation: 30 },
  serene: { name: "Serene Calm", bgLightness: 97, textSaturation: 15 },
  reflective: { name: "Reflective Quiet", bgLightness: 96, textSaturation: 18 },
  solemn: { name: "Solemn Grace", bgLightness: 94, textSaturation: 12 },
  nostalgic: { name: "Nostalgic Glow", bgLightness: 93, textSaturation: 25 },
  traditional: { name: "Traditional Elegance", bgLightness: 95, textSaturation: 20 },
  luminous: { name: "Luminous Night", bgLightness: 12, textSaturation: 20 },
  celebratory: { name: "Celebratory Spirit", bgLightness: 96, textSaturation: 28 },
  contemplative: { name: "Contemplative Dusk", bgLightness: 15, textSaturation: 15 },
  cozy: { name: "Cozy Hearth", bgLightness: 93, textSaturation: 22 },
  autumnal: { name: "Autumn Whisper", bgLightness: 94, textSaturation: 25 },
  energetic: { name: "Dynamic Spirit", bgLightness: 96, textSaturation: 30 },
  default: { name: "Seasonal Harmony", bgLightness: 95, textSaturation: 20 },
};

// Helper to build atmosphere config from visual identity
function buildAtmosphereConfig(
  visualIdentity: VisualIdentityData,
  h: number,
  s: number,
  l: number,
) {
  // Generate pattern if configured
  let backgroundPattern: { svg: string; opacity: number } | undefined;
  if (visualIdentity.pattern) {
    const patternSvg = getPatternByType(
      visualIdentity.pattern.type,
      h,
      s,
      l,
      visualIdentity.pattern.density as "sparse" | "medium" | "dense",
    );
    backgroundPattern = {
      svg: patternSvg,
      opacity: visualIdentity.pattern.density === "dense" ? 0.08 : visualIdentity.pattern.density === "medium" ? 0.06 : 0.04,
    };
  }

  // Generate texture from visual identity
  const texture = generateTexture(visualIdentity.texture);
  const textureWithDataUrl = {
    pattern: svgToDataUrl(texture.pattern),
    opacity: texture.opacity * (visualIdentity.texture.intensity || 1),
    blendMode: texture.blendMode,
  };

  // Generate symbols with proper colors
  const symbols = visualIdentity.symbols.map((sym) => {
    const symbolColor = `hsl(${h}, ${s}%, ${l}%)`;
    return {
      svg: getSymbolSvg(sym.element, sym.style as "outline" | "filled" | "brushstroke" | "stamp", symbolColor),
      position: positionMap[sym.position] || { x: "50%", y: "50%" },
      size: sizeMap[sym.size] || 50,
      opacity: sym.opacity,
      rotation: sym.rotation || 0,
    };
  });

  return {
    texture: textureWithDataUrl,
    backgroundPattern,
    symbols,
    border: visualIdentity.border
      ? {
          svg: "",
          width: 2,
          color: `hsl(${h}, ${s}%, ${l}%)`,
        }
      : undefined,
  };
}

// Get template name based on mood and variant
function getTemplateName(moods: string[], variant: "light" | "balanced" | "dark"): string {
  const primaryMood = moods[0] || "default";
  const moodStyle = moodTemplateStyles[primaryMood] || moodTemplateStyles.default;
  
  if (variant === "light") {
    return moodStyle.name;
  } else if (variant === "balanced") {
    // Use secondary mood if available
    const secondaryMood = moods[1] || primaryMood;
    const secondaryStyle = moodTemplateStyles[secondaryMood] || moodStyle;
    return secondaryStyle.name;
  } else {
    // Dark variant - evening/night version
    const darkMoods: Record<string, string> = {
      festive: "Evening Celebration",
      joyful: "Midnight Joy",
      warm: "Twilight Warmth",
      romantic: "Starlit Romance",
      serene: "Night Serenity",
      reflective: "Moonlit Reflection",
      solemn: "Reverent Night",
      luminous: "Lantern Light",
      contemplative: "Deep Contemplation",
      cozy: "Fireside Evening",
      default: "Evening Elegance",
    };
    return darkMoods[primaryMood] || darkMoods.default;
  }
}

// Atmosphere-specific templates generator (basic version without visual identity)
function getAtmosphereTemplates(atmosphereId: string, colorAccent: string): PdfTemplate[] {
  const parts = colorAccent.split(" ");
  const h = parseFloat(parts[0]) || 40;
  const s = parseFloat(parts[1]) || 50;
  const l = parseFloat(parts[2]) || 50;

  return [
    {
      id: `${atmosphereId}-light`,
      name: "Light Harmony",
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 30)}%, 95%) 0%, hsl(${h}, ${Math.min(s, 25)}%, 90%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 20)}%, 20%)`,
      accentColor: `hsl(${h}, ${s}%, ${l}%)`,
    },
    {
      id: `${atmosphereId}-balanced`,
      name: "Balanced Elegance",
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 15)}%, 98%) 0%, hsl(${h}, ${Math.min(s, 20)}%, 94%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 25)}%, 25%)`,
      accentColor: `hsl(${h}, ${Math.min(s + 10, 100)}%, ${Math.max(l - 10, 30)}%)`,
    },
    {
      id: `${atmosphereId}-dark`,
      name: "Deep Reverie",
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 40)}%, 15%) 0%, hsl(${h}, ${Math.min(s, 35)}%, 10%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 20)}%, 90%)`,
      accentColor: `hsl(${h}, ${Math.min(s + 15, 100)}%, ${Math.min(l + 15, 70)}%)`,
    },
  ];
}

// Enhanced atmosphere templates with visual identity - derives styling from mood, season, texture, pattern
function getEnhancedAtmosphereTemplates(
  atmosphereId: string,
  colorAccent: string,
  visualIdentity: VisualIdentityData,
): PdfTemplate[] {
  const parts = colorAccent.split(" ");
  const baseH = parseFloat(parts[0]) || 40;
  const baseS = parseFloat(parts[1]) || 50;
  const baseL = parseFloat(parts[2]) || 50;

  // Apply season-based adjustments
  const seasonAdj = seasonColorAdjustments[visualIdentity.season] || { hueShift: 0, satBoost: 0, lightBoost: 0 };
  const h = (baseH + seasonAdj.hueShift + 360) % 360;
  const s = Math.min(100, Math.max(0, baseS + seasonAdj.satBoost));
  const l = Math.min(100, Math.max(0, baseL + seasonAdj.lightBoost));

  // Get mood-based styling
  const moods = visualIdentity.mood || ["default"];
  const primaryMoodStyle = moodTemplateStyles[moods[0]] || moodTemplateStyles.default;

  // Build the atmosphere decoration config
  const atmosphereConfig = buildAtmosphereConfig(visualIdentity, h, s, l);

  // Texture intensity affects background opacity
  const textureIntensity = visualIdentity.texture.intensity || 0.3;
  
  // Determine if this is a "warm" or "cool" palette based on hue
  const isWarmPalette = (h >= 0 && h <= 60) || (h >= 300 && h <= 360);
  
  return [
    {
      id: `${atmosphereId}-light`,
      name: getTemplateName(moods, "light"),
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 25)}%, ${primaryMoodStyle.bgLightness}%) 0%, hsl(${h}, ${Math.min(s, 30)}%, ${primaryMoodStyle.bgLightness - 4}%) 100%)`,
      textColor: `hsl(${h}, ${primaryMoodStyle.textSaturation}%, 18%)`,
      accentColor: `hsl(${h}, ${s}%, ${l}%)`,
      atmosphere: atmosphereConfig,
    },
    {
      id: `${atmosphereId}-balanced`,
      name: getTemplateName(moods, "balanced"),
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 20)}%, 97%) 0%, hsl(${h}, ${Math.min(s, 25)}%, 92%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(primaryMoodStyle.textSaturation + 5, 35)}%, 22%)`,
      accentColor: `hsl(${h}, ${Math.min(s + 10, 100)}%, ${Math.max(l - 8, 35)}%)`,
      atmosphere: atmosphereConfig,
    },
    {
      id: `${atmosphereId}-dark`,
      name: getTemplateName(moods, "dark"),
      background: `linear-gradient(180deg, hsl(${h}, ${Math.min(s, 35)}%, ${isWarmPalette ? 12 : 10}%) 0%, hsl(${h}, ${Math.min(s, 30)}%, ${isWarmPalette ? 8 : 6}%) 100%)`,
      textColor: `hsl(${h}, ${Math.min(s, 15)}%, 92%)`,
      accentColor: `hsl(${h}, ${Math.min(s + 15, 100)}%, ${Math.min(l + 12, 65)}%)`,
      atmosphere: atmosphereConfig,
    },
  ];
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

  // Use pixel values for export (A4 at 96 DPI: 794 x 1123 px)
  const containerStyle: React.CSSProperties = forExport
    ? {
        position: "relative",
        width: "794px",
        height: "1123px",
        background: template.background,
        color: template.textColor,
        padding: "60px",
        boxSizing: "border-box",
        overflow: "hidden",
        fontFamily: isChinese ? "'Noto Serif SC', 'Songti SC', serif" : "'Cormorant Garamond', Georgia, serif",
      }
    : {
        position: "relative",
        width: "210mm",
        height: "297mm",
        background: template.background,
        color: template.textColor,
        padding: "15mm",
        overflow: "hidden",
      };

  return (
    <div style={containerStyle}>
      {/* Background texture layer */}
      {template.atmosphere?.texture && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `url("${template.atmosphere.texture.pattern}")`,
            backgroundSize: "100px 100px",
            backgroundRepeat: "repeat",
            opacity: template.atmosphere.texture.opacity,
            mixBlendMode: template.atmosphere.texture.blendMode as React.CSSProperties["mixBlendMode"],
            pointerEvents: "none",
            zIndex: 1,
          }}
        />
      )}

      {/* Background pattern layer */}
      {template.atmosphere?.backgroundPattern && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            opacity: template.atmosphere.backgroundPattern.opacity,
            pointerEvents: "none",
            zIndex: 2,
          }}
          dangerouslySetInnerHTML={{ __html: template.atmosphere.backgroundPattern.svg }}
        />
      )}

      {/* Decorative symbols */}
      {template.atmosphere?.symbols?.map((symbol, index) => (
        <div
          key={index}
          style={{
            position: "absolute",
            left: symbol.position.x,
            top: symbol.position.y,
            transform: `translate(-50%, -50%) rotate(${symbol.rotation}deg)`,
            opacity: symbol.opacity,
            width: `${symbol.size}px`,
            height: `${symbol.size}px`,
            pointerEvents: "none",
            zIndex: 3,
          }}
          dangerouslySetInnerHTML={{ __html: symbol.svg }}
        />
      ))}

      {/* Original content - now with relative positioning */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          height: "100%",
          display: "flex",
          flexDirection: "column" as const,
          fontFamily: isChinese ? "'Noto Serif SC', 'Songti SC', serif" : "'Cormorant Garamond', Georgia, serif",
        }}
      >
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

      {/* Border decoration on top */}
      {template.atmosphere?.border && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            zIndex: 20,
          }}
          dangerouslySetInnerHTML={{ __html: template.atmosphere.border.svg }}
        />
      )}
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
  const [showMotion, setShowMotion] = useState(true);
  const exportContainerRef = useRef<HTMLDivElement>(null);

  const isStandard = !input.atmosphere || input.atmosphere === "standard";
  const hasVisualIdentity = !isStandard && !!input.atmosphereData?.visualIdentity;
  const hasWebMotion = hasVisualIdentity && !!input.atmosphereData?.visualIdentity?.webMotion;

  // Template selection with visual identity fallback
  const templates = useMemo(() => {
    // Standard atmosphere: use original 7 templates
    if (isStandard) {
      return STANDARD_TEMPLATES;
    }

    // Non-standard atmosphere (festival/solar term)
    const atmosphereId = input.atmosphere || "standard";
    const colorAccent = input.atmosphereData?.colorAccent || "40 50% 50%";

    // Try to get visual identity from three sources:
    // 1. Directly from input.atmosphereData (passed from InputForm)
    // 2. From VISUAL_IDENTITY_MAP using the atmosphereId
    // 3. Fall back to basic templates without visual identity
    let visualIdentity = input.atmosphereData?.visualIdentity;

    // If not in input, try to load from VISUAL_IDENTITY_MAP
    if (!visualIdentity && atmosphereId !== "standard") {
      visualIdentity = VISUAL_IDENTITY_MAP[atmosphereId as keyof typeof VISUAL_IDENTITY_MAP];
    }

    // If we have visual identity, use enhanced templates
    if (visualIdentity) {
      return getEnhancedAtmosphereTemplates(atmosphereId, colorAccent, visualIdentity);
    }

    // No visual identity available: use basic atmosphere templates
    return getAtmosphereTemplates(atmosphereId, colorAccent);
  }, [isStandard, input.atmosphere, input.atmosphereData]);

  // Reset selection when dialog opens
  useEffect(() => {
    if (open && templates.length > 0) {
      setSelectedTemplate(templates[0].id);
    }
  }, [open]);

  const currentTemplate = templates.find((t) => t.id === selectedTemplate) || templates[0];

  const handleExport = async () => {
    if (!currentTemplate) return;

    setIsExporting(true);

    try {
      // Create a temporary container for full-size rendering
      const tempContainer = document.createElement("div");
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

      // Border colors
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

      // Helper to convert SVG string to base64 data URL for PDF export
      const svgToBase64DataUrl = (svgString: string): string => {
        // Clean the SVG string
        const cleanSvg = svgString.replace(/\n/g, "").replace(/\s\s+/g, " ").trim();

        // Convert to base64
        const base64 = btoa(unescape(encodeURIComponent(cleanSvg)));
        return `data:image/svg+xml;base64,${base64}`;
      };

      // Build atmosphere decoration layers if available
      let atmosphereLayers = "";

      if (currentTemplate.atmosphere) {
        // 1. Texture layer (paper, silk, ink-wash, etc.)
        if (currentTemplate.atmosphere.texture) {
          const textureDataUrl = svgToBase64DataUrl(currentTemplate.atmosphere.texture.pattern);
          atmosphereLayers += `
            <div style="
              position: absolute;
              inset: 0;
              background-image: url('${textureDataUrl}');
              background-size: 100px 100px;
              background-repeat: repeat;
              opacity: ${currentTemplate.atmosphere.texture.opacity};
              mix-blend-mode: ${currentTemplate.atmosphere.texture.blendMode};
              pointer-events: none;
              z-index: 1;
            "></div>
          `;
        }

        // 2. Background pattern layer (clouds, waves, rain, etc.)
        if (currentTemplate.atmosphere.backgroundPattern) {
          const patternDataUrl = svgToBase64DataUrl(currentTemplate.atmosphere.backgroundPattern.svg);
          atmosphereLayers += `
            <div style="
              position: absolute;
              inset: 0;
              background-image: url('${patternDataUrl}');
              background-size: 400px 400px;
              background-repeat: repeat;
              opacity: ${currentTemplate.atmosphere.backgroundPattern.opacity};
              pointer-events: none;
              z-index: 2;
            "></div>
          `;
        }

        // 3. Symbol decorations (lanterns, willow, moon, etc.)
        if (currentTemplate.atmosphere.symbols && currentTemplate.atmosphere.symbols.length > 0) {
          currentTemplate.atmosphere.symbols.forEach((symbol, index) => {
            const symbolDataUrl = svgToBase64DataUrl(symbol.svg);
            atmosphereLayers += `
              <div style="
                position: absolute;
                left: ${symbol.position.x};
                top: ${symbol.position.y};
                width: ${symbol.size}px;
                height: ${symbol.size}px;
                transform: translate(-50%, -50%) rotate(${symbol.rotation}deg);
                opacity: ${symbol.opacity};
                pointer-events: none;
                z-index: 3;
              ">
                <img src="${symbolDataUrl}" style="width: 100%; height: 100%; display: block;" />
              </div>
            `;
          });
        }
      }
      root.innerHTML = `
        <div style="position: relative; width: 794px; height: 1123px; background: ${currentTemplate.background}; color: ${currentTemplate.textColor}; padding: 60px; box-sizing: border-box; font-family: ${fontSerif}; overflow: hidden;">
        ${atmosphereLayers}  
        <div style="position: relative; z-index: 10; height: 100%; display: flex; flex-direction: column;">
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
      `;

      // Wait for fonts to load
      await document.fonts.ready;

      // Small delay to ensure rendering is complete
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Load libraries on-demand (avoids heavy TS typechecking of their packages)
      await Promise.all([
        loadExternalScript("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js"),
        loadExternalScript("https://cdn.jsdelivr.net/npm/jspdf@3.0.4/dist/jspdf.umd.min.js"),
      ]);

      if (!window.html2canvas || !window.jspdf?.jsPDF) {
        throw new Error("PDF export libraries failed to load");
      }

      // First, render without fixed height to measure actual content height
      const contentElement = root.firstElementChild as HTMLElement;
      const innerContent = contentElement.firstElementChild as HTMLElement;

      // Temporarily remove fixed height to measure natural content height
      contentElement.style.height = "auto";
      innerContent.style.height = "auto";

      // Measure the actual content height
      const naturalHeight = contentElement.scrollHeight;
      const targetHeight = 1123; // A4 height at 96 DPI
      const targetWidth = 794; // A4 width at 96 DPI

      // Calculate scale factor if content overflows
      const scaleFactor = naturalHeight > targetHeight ? targetHeight / naturalHeight : 1;

      // Apply scaling to fit content on single page
      if (scaleFactor < 1) {
        contentElement.style.transform = `scale(${scaleFactor})`;
        contentElement.style.transformOrigin = "top left";
        contentElement.style.width = `${targetWidth / scaleFactor}px`;
        contentElement.style.height = "auto";
      } else {
        contentElement.style.height = `${targetHeight}px`;
      }

      const canvas = await window.html2canvas(root.firstElementChild as HTMLElement, {
        // Scale 2 = 300 DPI for crisp, sharp text suitable for professional printing
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: null,
        width: targetWidth,
        height: targetHeight,
      });

      // Clean up temp container
      document.body.removeChild(tempContainer);

      // Use JPEG with 95% quality for crisp text and sharp edges while reducing file size
      // High quality JPEG preserves text clarity better than lower settings
      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      const pdf = new window.jspdf.jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true, // Enable PDF compression
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      // Use JPEG format with MEDIUM compression (better quality than FAST)
      pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "MEDIUM");

      // Generate filename: What Eat-Menu-at-{location}-for-{date}-{language}
      const sanitizedLocation = input.location
        .replace(/[^a-zA-Z0-9\s]/g, "")
        .replace(/\s+/g, "-")
        .substring(0, 30);
      const formattedDate = input.date; // Already in YYYY-MM-DD format
      const languageMap: Record<string, string> = { en: "English", cn: "Chinese", bilingual: "Bilingual" };
      const languageLabel = languageMap[input.language] || "English";
      const filename = `What Eat-Menu-at-${sanitizedLocation}-for-${formattedDate}-${languageLabel}.pdf`;
      pdf.save(filename);

      // Notify parent of successful export for usage tracking
      onExportSuccess?.();

      onOpenChange(false);
    } catch (error) {
      console.error("PDF export failed:", error);
    } finally {
      setIsExporting(false);
    }
  };

  if (!currentTemplate) return null;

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
                    </button>
                  ))}
                </div>
              </ScrollArea>
            </div>
          </div>

          {/* Right: Preview */}
          <div className="flex-1 p-6 overflow-auto bg-muted/20">
            <div className="flex items-center justify-between mb-4">
              <p className="text-sm text-muted-foreground">{t.exportPdf?.preview || "Preview"} (A4)</p>
              {/* Motion toggle - only show for atmospheres with web motion */}
              {hasWebMotion && (
                <div className="flex items-center gap-2">
                  <Switch id="motion-toggle" checked={showMotion} onCheckedChange={setShowMotion} />
                  <Label htmlFor="motion-toggle" className="text-xs text-muted-foreground flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    Animation
                  </Label>
                </div>
              )}
            </div>
            <div className="flex justify-center">
              <div
                className="origin-top shadow-2xl relative"
                style={{
                  transform: "scale(0.38)",
                  marginBottom: "-400px",
                }}
              >
                <MenuContent
                  menu={menu}
                  input={input}
                  currencySymbol={currencySymbol}
                  template={currentTemplate}
                  forExport={false}
                />
                {/* Web motion layer - only for enhanced atmospheres with motion */}
                {hasWebMotion && showMotion && (
                  <WebMotionLayer
                    config={input.atmosphereData?.visualIdentity?.webMotion as VisualIdentity["webMotion"]}
                    accentColor={input.atmosphereData?.colorAccent || "40 50% 50%"}
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button onClick={handleExport} disabled={isExporting}>
            {isExporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
            {t.common.confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
