/**
 * ## Modification Guide
 * Contract: owner identity is injected from verified Auth, never from the body.
 * Logic: receipts are read-only; permanent deletion accepts only owned deleted menus.
 * Storage: exact owner/menu prefix; best-effort cleanup never blocks menu deletion.
 */
import { buildCorsHeaders } from "../cors.ts";
import {
  listExportObjects,
  removeExportObjects,
  exportPathMenu,
  UUID_PATTERN,
  type ExportStorage,
} from "../menu-export-cleanup.ts";

export const PURCHASE_MANAGEMENT_VERSION = "phase10-v1";
export interface ManagementMenu {
  id: string;
  user_id: string;
  status: string;
}
export interface ManagementPurchase {
  provider: string;
  provider_session_id: string;
}
export interface ManagementDependencies {
  authenticate(req: Request): Promise<string | null>;
  findPaidPurchase(id: string, userId: string): Promise<ManagementPurchase | null>;
  receipt(sessionId: string): Promise<string | null>;
  findMenu(id: string): Promise<ManagementMenu | null>;
  deleteMenu(id: string, userId: string): Promise<boolean>;
  storage: ExportStorage;
  warn(event: string): void;
}

function safeReceipt(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.hostname === "stripe.com" || url.hostname.endsWith(".stripe.com"))
    );
  } catch {
    return false;
  }
}
export function purchaseManagementHandler(
  kind: "receipt" | "delete",
  deps: ManagementDependencies
) {
  return async (req: Request): Promise<Response> => {
    const headers = {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    };
    const response = (body: Record<string, unknown>, status = 200) =>
      new Response(JSON.stringify({ ...body, version: PURCHASE_MANAGEMENT_VERSION }), {
        headers,
        status,
      });
    if (req.method === "OPTIONS") return new Response(null, { headers });
    if (req.method !== "POST") return response({ error: "method_not_allowed" }, 405);
    try {
      const userId = await deps.authenticate(req);
      if (!userId) return response({ error: "unauthorized" }, 401);
      const body: unknown = await req.json().catch(() => null);
      const key = kind === "receipt" ? "purchaseId" : "menuId";
      if (!body || typeof body !== "object" || Array.isArray(body) || !(key in body))
        return response({ error: "invalid_request" }, 400);
      const id = (body as Record<string, unknown>)[key];
      if (typeof id !== "string" || !UUID_PATTERN.test(id))
        return response({ error: "invalid_request" }, 400);
      if (kind === "receipt") {
        const purchase = await deps.findPaidPurchase(id, userId);
        if (!purchase) return response({ error: "purchase_not_found" }, 404);
        if (purchase.provider !== "stripe" || !purchase.provider_session_id)
          return response({ receipt_url: null });
        const receiptUrl = await deps.receipt(purchase.provider_session_id);
        if (receiptUrl && !safeReceipt(receiptUrl)) throw new Error("invalid_receipt_url");
        return response({ receipt_url: receiptUrl });
      }
      const menu = await deps.findMenu(id);
      // An absent resource is a successful no-op, without disclosing former ownership.
      if (!menu) return response({ state: "deleted" });
      if (menu.user_id !== userId) return response({ error: "menu_not_found" }, 404);
      if (menu.status !== "deleted") return response({ error: "menu_not_deleted" }, 409);
      try {
        const paths = (await listExportObjects(deps.storage, `${userId}/${id}`)).filter((path) => {
          const mapped = exportPathMenu(path);
          return mapped?.userId === userId && mapped.menuId === id;
        });
        await removeExportObjects(deps.storage, paths);
      } catch {
        deps.warn("menu_export_cleanup_failed_continuing_delete");
      }
      if (!(await deps.deleteMenu(id, userId))) {
        const current = await deps.findMenu(id);
        if (current) return response({ error: "menu_not_deleted" }, 409);
      }
      return response({ state: "deleted" });
    } catch {
      deps.warn(
        kind === "receipt" ? "purchase_receipt_unavailable" : "permanent_delete_unavailable"
      );
      return response({ error: "service_unavailable" }, 503);
    }
  };
}
