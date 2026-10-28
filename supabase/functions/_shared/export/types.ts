/**
 * Unified Export Platform Types (Phase 5).
 * Seam for server-side vector PDF rendering, template builders, and job tracking.
 */

export type ExportType = "menu_pdf" | "menu_card" | "dish_pack" | "menu_data";
export type ExportFormat = "pdf" | "png" | "jpg" | "json";
export type ExportStatus = "pending" | "completed" | "failed";

export interface RenderResult {
  data: Uint8Array;
  mimeType: string;
  durationMs: number;
  rendererName: string;
}

export interface PdfRenderer {
  readonly name: string;
  available(): boolean;
  render(html: string, options?: { format?: string; landscape?: boolean }): Promise<RenderResult>;
}

export interface ExportJobRecord {
  id?: string;
  user_id: string;
  menu_id: string;
  request_id: string;
  type: ExportType;
  format: ExportFormat;
  content_hash: string;
  template_version: string;
  language: string;
  storage_path?: string | null;
  file_size_bytes?: number | null;
  duration_ms?: number | null;
  status: ExportStatus;
  error_code?: string | null;
  error_reference?: string | null;
  created_at?: string;
  completed_at?: string | null;
}

export interface BuildMenuHtmlOptions {
  language?: string;
  theme?: string;
  density?: "standard" | "compact" | "dense";
}

export interface BuildRecipeHtmlOptions {
  language?: string;
  dishIndex?: number;
  totalDishes?: number;
}
