/**
 * ## Modification Guide
 * Design: none (server-only bookkeeping for weekly PDF credits and refund eligibility).
 * Logic: one atomic `use_pdf_export_for` RPC per successful export. The database takes the
 * weekly PDF credit (subscriptions only; Menu Pass never uses one) and writes the export-log
 * row in the same transaction, so a failed log write also undoes the credit: a failed export
 * neither consumes a credit nor counts as an export. The export-job key is generated on the
 * server once per export and replays idempotently, so a retried call cannot double-charge and
 * a client cannot reuse a key to hide exports.
 * Data: runtime-independent; inject any RPC caller (supabase-js `rpc` or repository).
 */
export interface ExportUseArgs {
  p_user: string;
  p_menu: string;
  p_menu_pass: boolean;
  p_export_key: string;
  p_consume: boolean;
}

export type ExportUseRpc = (
  name: "use_pdf_export_for",
  args: ExportUseArgs
) => PromiseLike<{ data: unknown; error: unknown }>;

export interface ExportUseEntry {
  userId: string;
  menuId: string;
  /** True when the menu had a paid Menu Pass at the time of the export. */
  menuPass: boolean;
  /** True when the export uses a weekly subscription PDF credit. */
  consume: boolean;
  /** Which server step produced the PDF, e.g. "export-menu". */
  source: string;
}

export interface ExportUseResult {
  allowed: boolean;
  used: number | null;
  quota: number | null;
  tier: string | null;
  jobKey: string;
}

export const newExportJobKey = (source: string, uuid: () => string = () => crypto.randomUUID()) =>
  `${source}:${uuid()}`;

const intOrNull = (value: unknown) => (Number.isInteger(value) ? (value as number) : null);

/**
 * Charges the export atomically. Retries once with the same key (idempotent), then throws
 * `export_use_unavailable` so the caller fails the export without any credit being used.
 */
export async function chargePdfExport(
  rpc: ExportUseRpc,
  entry: ExportUseEntry,
  jobKey: string = newExportJobKey(entry.source),
  attempts = 2
): Promise<ExportUseResult> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const { data, error } = await rpc("use_pdf_export_for", {
      p_user: entry.userId,
      p_menu: entry.menuId,
      p_menu_pass: entry.menuPass,
      p_export_key: jobKey,
      p_consume: entry.consume,
    });
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    if (!error && row && typeof row.allowed === "boolean") {
      return {
        allowed: row.allowed,
        used: intOrNull(row.used),
        quota: intOrNull(row.quota),
        tier: typeof row.tier === "string" ? row.tier : null,
        jobKey,
      };
    }
    lastError = error ?? new Error("invalid_export_use_response");
  }
  throw Object.assign(new Error("export_use_unavailable"), { cause: lastError });
}

/** Adapts the service REST repository (`rpc/<name>`) to the export charge. */
export const repositoryExportUseRpc =
  (repository: { request<T>(path: string, init?: RequestInit): Promise<T> }): ExportUseRpc =>
  async (name, args) => {
    try {
      const data = await repository.request<unknown>(`rpc/${name}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      return { data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  };
