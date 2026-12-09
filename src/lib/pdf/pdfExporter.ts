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
 * Choose an html2canvas scale factor based on `navigator.deviceMemory` (in GiB).
 *
 * - Desktop / high-memory (`>= 8` GiB) and browsers that do not expose
 *   `navigator.deviceMemory` (Safari, Firefox, SSR) keep `defaultScale` (4),
 *   leaving desktop output dimensions and quality identical.
 * - Mid-memory devices (`>= 4` and `< 8` GiB) cap at scale 3.
 * - Low-memory devices (`< 4` GiB) cap at scale 2.
 */
export function selectCanvasScale(
  deviceMemory?: number,
  defaultScale: number = PDF_PRESS_QUALITY.canvasScale
): number {
  if (typeof deviceMemory !== "number" || !Number.isFinite(deviceMemory) || deviceMemory <= 0) {
    return defaultScale;
  }
  if (deviceMemory >= 8) {
    return defaultScale;
  }
  if (deviceMemory >= 4) {
    return Math.min(defaultScale, 3);
  }
  return Math.min(defaultScale, 2);
}

function readNavigatorDeviceMemory(): number | undefined {
  if (typeof navigator === "undefined") return undefined;
  const nav = navigator as Navigator & { deviceMemory?: number };
  return nav.deviceMemory;
}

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
    scale: options.scale ?? selectCanvasScale(readNavigatorDeviceMemory()),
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
 * Browser fallback for the full menu PDF: page 1 is the already-sized menu card,
 * followed by one captured A4 page per recipe (HTML from `recipePages.ts`).
 */
export async function exportMenuWithRecipesPdf(
  cardElement: HTMLElement,
  recipePagesHtml: string[],
  filename: string
): Promise<void> {
  const { default: jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  const addCanvas = (canvas: HTMLCanvasElement) =>
    pdf.addImage(
      canvas.toDataURL("image/jpeg", PDF_PRESS_QUALITY.jpegQuality),
      "JPEG",
      0,
      0,
      pdfWidth,
      pdfHeight,
      undefined,
      PDF_PRESS_QUALITY.jpegCompression
    );
  addCanvas(await captureCanvas(cardElement, { width: A4_WIDTH, height: A4_HEIGHT }));
  const container = createOffscreenContainer();
  try {
    for (const html of recipePagesHtml) {
      container.innerHTML = html;
      const root = container.firstElementChild as HTMLElement;
      pdf.addPage();
      addCanvas(await captureCanvas(root, { width: A4_WIDTH, height: A4_HEIGHT }));
    }
  } finally {
    container.remove();
  }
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

/**
 * Mount the rendered HTML into an offscreen but on-canvas-friendly container.
 * Uses fixed positioning + opacity 0 (rather than left:-9999px) because
 * html2canvas computes coordinates relative to the viewport.
 */
export function createOffscreenContainer(): HTMLDivElement {
  const c = document.createElement("div");
  c.style.position = "fixed";
  c.style.left = "0";
  c.style.top = "0";
  c.style.opacity = "0";
  c.style.pointerEvents = "none";
  c.style.zIndex = "-9999";
  document.body.appendChild(c);
  return c;
}

/**
 * Apply an overflow scale-down so an A4-width root stays within A4 page height.
 */
export function fitToA4(contentElement: HTMLElement): void {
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
}

/**
 * Render a per-dish multi-page PDF. The caller provides a function that
 * returns the HTML for each dish; this helper handles the offscreen container,
 * page breaks, capture, and download.
 */
export async function exportDishesPdf<T>(
  dishes: T[],
  menuId: string,
  _language: string,
  getDishHtml: (dish: T, dishIndex: number, totalDishes: number) => string
): Promise<void> {
  const tempContainer = createOffscreenContainer();
  try {
    const { default: jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();

    for (let i = 0; i < dishes.length; i++) {
      if (i > 0) pdf.addPage();
      tempContainer.innerHTML = getDishHtml(dishes[i], i, dishes.length);
      const root = tempContainer.firstElementChild as HTMLElement;

      const canvas = await captureCanvas(root, {
        scale: selectCanvasScale(readNavigatorDeviceMemory()),
      });
      const imgData = canvas.toDataURL("image/jpeg", 0.98);
      pdf.addImage(imgData, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "SLOW");
    }

    pdf.save(`eatae-dishes-${menuId.slice(0, 8)}.pdf`);
  } finally {
    if (tempContainer.parentNode) {
      tempContainer.parentNode.removeChild(tempContainer);
    }
  }
}
