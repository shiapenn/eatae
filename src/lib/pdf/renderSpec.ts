/**
 * PDF Export — Render Spec
 *
 * Pure function that maps a dish count + options to a complete layout
 * specification. No DOM access. No browser APIs. Fully unit-testable.
 *
 * ## Modification Guide
 * All layout size decisions live in this file. To adjust sizing for a new
 * dish-count range, add an entry to `DISH_COUNT_THRESHOLDS`. Do NOT embed
 * sizing logic in `ExportPdfDialog.tsx` or `AdminExportDialog.tsx` —
 * keeping it centralised guarantees export and preview stay in sync.
 *
 * The two existing thresholds match the legacy export contract:
 *   • 1–6 dishes → spacious "standard" layout
 *   • 7–12 dishes → compact layout (see export-layout-constraints memory)
 */

import {
  A4_HEIGHT,
  A4_WIDTH,
  type DishGridConfig,
  type ExportOptions,
  type PdfRenderSpec,
} from "./types";

interface SizingPair {
  /** Pixel values for export rendering (html2canvas needs concrete px). */
  export: DishGridConfig;
  /** rem values for the on-screen React preview. */
  preview: DishGridConfig;
}

const DISH_COUNT_THRESHOLDS: ReadonlyArray<{ max: number; sizing: SizingPair }> = [
  {
    max: 6,
    sizing: {
      export: {
        dishPadding: "12px",
        dishMargin: "12px",
        dishNumberSize: "28px",
        dishNameSize: "18px",
        dishNameCnSize: "14px",
        dishCostSize: "16px",
        dishIntroSize: "10px",
        dishIntroMargin: "40px",
        manifestoPadding: "24px",
        manifestoMargin: "24px",
        manifestoFontSize: "14px",
        headerMargin: "32px",
        titleSize: "32px",
        subtitleSize: "20px",
        footerPadding: "24px",
      },
      preview: {
        dishPadding: "0.75rem",
        dishMargin: "0.75rem",
        dishNumberSize: "1.5rem",
        dishNameSize: "1.125rem",
        dishNameCnSize: "0.875rem",
        dishCostSize: "1rem",
        dishIntroSize: "0.625rem",
        dishIntroMargin: "2.5rem",
        manifestoPadding: "1.5rem",
        manifestoMargin: "1.5rem",
        manifestoFontSize: "0.875rem",
        headerMargin: "2rem",
        titleSize: "1.875rem",
        subtitleSize: "1.125rem",
        footerPadding: "1.5rem",
      },
    },
  },
  {
    max: Number.POSITIVE_INFINITY,
    sizing: {
      export: {
        dishPadding: "6px",
        dishMargin: "6px",
        dishNumberSize: "20px",
        dishNameSize: "14px",
        dishNameCnSize: "11px",
        dishCostSize: "13px",
        dishIntroSize: "10px",
        dishIntroMargin: "30px",
        manifestoPadding: "12px",
        manifestoMargin: "12px",
        manifestoFontSize: "11px",
        headerMargin: "20px",
        titleSize: "26px",
        subtitleSize: "15px",
        footerPadding: "14px",
      },
      preview: {
        dishPadding: "0.375rem",
        dishMargin: "0.375rem",
        dishNumberSize: "1.25rem",
        dishNameSize: "0.875rem",
        dishNameCnSize: "0.6875rem",
        dishCostSize: "0.8125rem",
        dishIntroSize: "0.625rem",
        dishIntroMargin: "1.875rem",
        manifestoPadding: "0.75rem",
        manifestoMargin: "0.75rem",
        manifestoFontSize: "0.6875rem",
        headerMargin: "1.25rem",
        titleSize: "1.625rem",
        subtitleSize: "0.9375rem",
        footerPadding: "0.875rem",
      },
    },
  },
];

function pickSizing(dishCount: number): SizingPair {
  for (const threshold of DISH_COUNT_THRESHOLDS) {
    if (dishCount <= threshold.max) return threshold.sizing;
  }
  // Unreachable — last threshold has max = Infinity.
  return DISH_COUNT_THRESHOLDS[DISH_COUNT_THRESHOLDS.length - 1].sizing;
}

/**
 * Build a complete layout spec from a dish count and export options.
 *
 * @param dishCount Number of dishes the layout must accommodate.
 * @param options   When `options.forExport` is true (default), returns
 *                  pixel sizing suitable for html2canvas. Otherwise returns
 *                  rem sizing suitable for the on-screen React preview.
 */
export function buildRenderSpec(
  dishCount: number,
  options: ExportOptions & { forExport?: boolean } = {},
): PdfRenderSpec {
  const forExport = options.forExport ?? true;
  const sizingPair = pickSizing(Math.max(1, dishCount));
  return {
    pageSize: { width: A4_WIDTH, height: A4_HEIGHT },
    orientation: "portrait",
    grid: forExport ? sizingPair.export : sizingPair.preview,
    forExport,
  };
}

/**
 * Convenience helper preserving the legacy `getDynamicSizing(count, forExport)`
 * call signature used by the dialogs. Returns just the grid (most callers
 * only need sizing, not the full spec).
 */
export function getDynamicSizing(dishCount: number, forExport = true): DishGridConfig {
  return buildRenderSpec(dishCount, { forExport }).grid;
}
