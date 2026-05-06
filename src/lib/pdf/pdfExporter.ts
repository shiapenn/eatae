/**
 * PDF Export — Async Side-Effect Layer
 *
 * Wraps html2canvas + jsPDF behind two simple async functions. Both libraries
 * are loaded via dynamic `import()` so they are split into their own chunks
 * and never appear in the initial bundle. Verified in `npm run build` output.
 *
 * ## Modification Guide
 * - Press-quality knobs (canvas scale, JPEG quality, compression mode) live
 *   in `types.ts > PDF_PRESS_QUALITY`.
 * - Add new export formats here as new exported functions; do NOT call
 *   jspdf / html2canvas directly from React components.
 * - The `element` passed in is captured as-is. Layout/sizing decisions
 *   belong in `renderSpec.ts`.
 */

import { A4_HEIGHT, A4_WIDTH, PDF_PRESS_QUALITY } from "./types";

/**
 * Capture an HTMLElement to a canvas using html2canvas, with our
 * press-quality defaults applied.
 */
async function captureCanvas(
  element: HTMLElement,
  options: { scale?: number; width?: number; height?: number } = {}
): Promise<HTMLCanvasElement> {
  const { default: html2canvas } = await import("html2canvas");

  // Wait for fonts and one paint frame to ensure a stable capture.
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await new Promise((resolve) => setTimeout(resolve, 100));

  return html2canvas(element, {
    scale: options.scale ?? PDF_PRESS_QUALITY.canvasScale,
    useCORS: true,
    logging: false,
    backgroundColor: null,
    ...(options.width !== undefined ? { width: options.width } : {}),
    ...(options.height !== undefined ? { height: options.height } : {}),
  });
}

/**
 * Render an HTMLElement to an A4 PDF and trigger a download.
 *
 * The element should already be sized to the A4 page dimensions exposed in
 * `types.ts` (A4_WIDTH × A4_HEIGHT in CSS px). Use `buildRenderSpec()` to
 * keep sizing in sync with the on-screen preview.
 */
export async function exportToPdf(element: HTMLElement, filename: string): Promise<void> {
  const [{ default: jsPDF }, canvas] = await Promise.all([
    import("jspdf"),
    captureCanvas(element, { width: A4_WIDTH, height: A4_HEIGHT }),
  ]);

  const imgData = canvas.toDataURL("image/jpeg", PDF_PRESS_QUALITY.jpegQuality);
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  pdf.addImage(
    imgData,
    "JPEG",
    0,
    0,
    pdfWidth,
    pdfHeight,
    undefined,
    PDF_PRESS_QUALITY.jpegCompression
  );
  pdf.save(filename);
}

/**
 * Render an HTMLElement to a high-resolution JPG and trigger a download.
 */
export async function exportToJpg(
  element: HTMLElement,
  filename: string,
  options: { scale?: number } = {}
): Promise<void> {
  const canvas = await captureCanvas(element, {
    scale: options.scale ?? 3,
    width: A4_WIDTH,
    height: A4_HEIGHT,
  });
  const dataUrl = canvas.toDataURL("image/jpeg", 0.95);
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  link.click();
}

/**
 * Multi-page PDF builder. Use when you need to add several captured pages
 * (e.g., individual-dish recipe pages) into one document. The page geometry
 * is fixed to A4 portrait.
 */
export async function createMultiPagePdf(
  capture: (pageIndex: number, addPage: (canvas: HTMLCanvasElement) => void) => Promise<number>,
  filename: string
): Promise<void> {
  const { default: jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  let pageCount = 0;

  const addPage = (canvas: HTMLCanvasElement) => {
    if (pageCount > 0) pdf.addPage();
    const imgData = canvas.toDataURL("image/jpeg", PDF_PRESS_QUALITY.jpegQuality);
    pdf.addImage(
      imgData,
      "JPEG",
      0,
      0,
      pdfWidth,
      pdfHeight,
      undefined,
      PDF_PRESS_QUALITY.jpegCompression
    );
    pageCount++;
  };

  const totalPages = await capture(0, addPage);
  // capture() drives the loop; totalPages returned for symmetry but pageCount is authoritative.
  void totalPages;

  pdf.save(filename);
}

/** Re-export for convenience so call sites only import from this module. */
export { captureCanvas };
