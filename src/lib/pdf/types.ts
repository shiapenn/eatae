/**
 * PDF Export — Shared Type Definitions
 *
 * ## Modification Guide
 * Pure type module. No runtime logic. To add a new sizing tier or option,
 * extend the relevant interface here, then update `renderSpec.ts` (sizing)
 * or `pdfExporter.ts` (export options).
 */

/** A4 dimensions in CSS pixels at 96 DPI. */
export const A4_WIDTH = 794;
export const A4_HEIGHT = 1123;

/** Press-quality html2canvas / jsPDF defaults. */
export const PDF_PRESS_QUALITY = {
  /** 4x scale ≈ 384 DPI. */
  canvasScale: 4,
  /** JPEG quality for canvas → PDF embed. */
  jpegQuality: 0.98,
  /** jsPDF compression mode for max fidelity. */
  jpegCompression: "SLOW" as const,
} as const;

/**
 * Per-element sizing returned for a given dish count.
 * Values are pixel strings ready to drop into inline `style="..."`.
 */
export interface DishGridConfig {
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
 * Same shape as DishGridConfig but expressed in rem — used for the
 * on-screen React preview (so it scales with viewport zoom).
 */
export type DishGridPreviewConfig = DishGridConfig;

export interface ExportOptions {
  /** Output canvas scale (overrides PDF_PRESS_QUALITY.canvasScale if provided). */
  scale?: number;
  /** When true, returns the file as a download in the browser (default true). */
  download?: boolean;
}

export interface PdfRenderSpec {
  pageSize: { width: number; height: number };
  orientation: "portrait" | "landscape";
  grid: DishGridConfig;
  /** True when caller asked for the export-pixel sizing; false for rem preview. */
  forExport: boolean;
}
