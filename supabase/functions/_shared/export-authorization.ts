/**
 * ## Modification Guide
 * Design: denied exports use the existing localized access/error surfaces.
 * Logic: resolve fresh menu access, then charge the export once through the atomic
 * export-use RPC (weekly credit for subscriptions + refund-eligibility log in one
 * transaction). Any failure throws before the client renders, and nothing is charged.
 * Data: verified viewer and service repository; Menu Pass never uses tier quota.
 */
import { createAccessResolver } from "./resolver.ts";
import type { MenuRepository } from "./menu-repository.ts";
import { chargePdfExport, repositoryExportUseRpc } from "./export-log.ts";
export async function authorizeMenuExport(
  repository: MenuRepository,
  viewer: string,
  menuId: string
) {
  const access = await createAccessResolver(repository)(viewer, menuId);
  if (access.pdf !== "clean")
    return { status: 403, body: { allowed: false, error: "menu_export_restricted" } };
  const unlimited = access.pdfQuota === "unlimited";
  const result = await chargePdfExport(repositoryExportUseRpc(repository), {
    userId: viewer,
    menuId,
    menuPass: access.reason === "paid_menu",
    consume: !unlimited,
    source: "authorize-menu-export",
  });
  if (unlimited) {
    if (!result.allowed) throw new Error("export_use_unavailable");
    return { status: 200, body: { allowed: true, quota_mode: "unlimited" } };
  }
  const { allowed, used, quota, tier } = result;
  return {
    status: allowed ? 200 : 429,
    body: { allowed, used, quota, tier, quota_mode: "tier" },
  };
}
