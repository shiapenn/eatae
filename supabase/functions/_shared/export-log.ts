/**
 * ## Modification Guide
 * Design: none (server-only bookkeeping for refund eligibility).
 * Logic: one durable log row per successful PDF export through the service-only
 * `log_pdf_export` RPC. The export-job key is generated on the server once per export,
 * so a retried write cannot double-count and a client cannot reuse a key to hide exports.
 * Data: runtime-independent; inject any RPC caller (supabase-js `rpc` or repository).
 */
export type ExportLogRpc = (
  name: "log_pdf_export",
  args: { p_user: string; p_menu: string; p_menu_pass: boolean; p_export_key: string }
) => PromiseLike<{ error: unknown }>;

export interface ExportLogEntry {
  userId: string;
  menuId: string;
  /** True when the menu had a paid Menu Pass at the time of the export. */
  menuPass: boolean;
  /** Which server step produced the PDF, e.g. "export-menu". */
  source: string;
}

export const newExportJobKey = (source: string, uuid: () => string = () => crypto.randomUUID()) =>
  `${source}:${uuid()}`;

/** Writes the log row; retries once with the same key, then throws so the export fails closed. */
export async function recordPdfExport(
  rpc: ExportLogRpc,
  entry: ExportLogEntry,
  jobKey: string = newExportJobKey(entry.source),
  attempts = 2
): Promise<string> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const { error } = await rpc("log_pdf_export", {
      p_user: entry.userId,
      p_menu: entry.menuId,
      p_menu_pass: entry.menuPass,
      p_export_key: jobKey,
    });
    if (!error) return jobKey;
    lastError = error;
  }
  throw new Error("export_log_unavailable", { cause: lastError });
}

/** Adapts the service REST repository (`rpc/<name>`) to the log writer. */
export const repositoryExportLogRpc =
  (repository: { request<T>(path: string, init?: RequestInit): Promise<T> }): ExportLogRpc =>
  async (name, args) => {
    try {
      await repository.request(`rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
      return { error: null };
    } catch (error) {
      return { error };
    }
  };
