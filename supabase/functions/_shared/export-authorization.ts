/**
 * ## Modification Guide
 * Design: denied exports use the existing localized access/error surfaces.
 * Logic: resolve fresh menu access and consume tier quota before rendering.
 * Data: verified viewer and service repository; Menu Pass never uses tier quota.
 */
import { createAccessResolver } from "./resolver.ts";
import type { MenuRepository } from "./menu-repository.ts";
export async function authorizeMenuExport(
  repository: MenuRepository,
  viewer: string,
  menuId: string
) {
  const access = await createAccessResolver(repository)(viewer, menuId);
  if (access.pdf !== "clean")
    return { status: 403, body: { allowed: false, error: "menu_export_restricted" } };
  if (access.pdfQuota === "unlimited")
    return { status: 200, body: { allowed: true, quota_mode: "unlimited" } };
  const data = await repository.request<unknown>("rpc/consume_usage_quota_for", {
    method: "POST",
    body: JSON.stringify({ p_kind: "pdf", p_user: viewer }),
  });
  const row = Array.isArray(data) ? data[0] : data;
  if (
    !row ||
    typeof row.allowed !== "boolean" ||
    !Number.isInteger(row.used) ||
    !Number.isInteger(row.quota)
  )
    throw new Error("export_quota_unavailable");
  return { status: row.allowed ? 200 : 429, body: { ...row, quota_mode: "tier" } };
}
