/**
 * ## Modification Guide
 * Policy: only UUID owner/menu paths map to menus; unknown paths never purge.
 * Logic: list completely before removal so pagination cannot skip shifted objects.
 * Data: Storage API only; lookup errors never imply a missing menu.
 */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EXPORT_CLEANUP_VERSION = "phase10-v4";
export interface StorageEntry {
  name: string;
  id?: string | null;
  metadata?: unknown;
  created_at?: string | null;
}
export interface ExportStorage {
  list(
    prefix: string,
    options: { limit: number; offset: number; sortBy: { column: string; order: string } }
  ): PromiseLike<{ data: StorageEntry[] | null; error: unknown }>;
  remove(paths: string[]): PromiseLike<{ error: unknown }>;
}
export function exportPathMenu(path: string): { userId: string; menuId: string } | null {
  const p = path.split("/");
  if (
    p.length !== 3 ||
    !UUID_PATTERN.test(p[0]) ||
    !UUID_PATTERN.test(p[1]) ||
    !p[2] ||
    p[2] === "." ||
    p[2] === ".."
  )
    return null;
  return { userId: p[0], menuId: p[1] };
}
export async function listExportObjects(storage: ExportStorage, prefix = ""): Promise<string[]> {
  return (await listExportObjectMetadata(storage, prefix)).map((object) => object.path);
}
export interface ExportObject {
  path: string;
  created_at: string | null;
}
export async function listExportObjectMetadata(
  storage: ExportStorage,
  prefix = ""
): Promise<ExportObject[]> {
  const pending = [prefix],
    files: ExportObject[] = [];
  while (pending.length) {
    const folder = pending.pop();
    if (folder === undefined) break;
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await storage.list(folder, {
        limit: 100,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error || !data) throw new Error("export_storage_list_failed");
      for (const item of data) {
        if (!item.name || item.name.includes("/") || item.name === "." || item.name === "..")
          throw new Error("invalid_storage_entry");
        const path = folder ? `${folder}/${item.name}` : item.name;
        if (item.id || item.metadata) files.push({ path, created_at: item.created_at ?? null });
        else pending.push(path);
      }
      if (data.length < 100) break;
    }
  }
  return files;
}
export async function removeExportObjects(
  storage: ExportStorage,
  paths: string[]
): Promise<number> {
  let count = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100),
      { error } = await storage.remove(chunk);
    if (error) throw new Error("export_storage_remove_failed");
    count += chunk.length;
  }
  return count;
}
export async function orphanExportObjects(
  paths: string[],
  existingMenus: (ids: string[]) => Promise<Set<string>>
): Promise<{ orphanPaths: string[]; skippedUnmapped: number }> {
  const mapped = paths.map((path) => ({ path, mapped: exportPathMenu(path) }));
  const ids = [...new Set(mapped.flatMap((x) => (x.mapped ? [x.mapped.menuId] : [])))],
    existing = new Set<string>();
  for (let i = 0; i < ids.length; i += 100)
    for (const id of await existingMenus(ids.slice(i, i + 100))) existing.add(id);
  return {
    orphanPaths: mapped
      .filter((x) => x.mapped && !existing.has(x.mapped.menuId))
      .map((x) => x.path),
    skippedUnmapped: mapped.filter((x) => !x.mapped).length,
  };
}
/** Scheduled caller: an API key (`apikey`, e.g. sb_publishable_* per R8) or legacy
 * Bearer header plus a single-use code issued by public.issue_export_cleanup_code() and
 * consumed atomically by the service-only consume_export_cleanup_code RPC (the database
 * compares SHA-256 hashes). Missing, malformed, expired, used or forged codes and RPC
 * failures are all rejected alike. */
export const CLEANUP_CODE_PATTERN = /^[0-9a-f]{64}$/;
export async function cleanupCodeAuthorized(input: {
  auth: string | null;
  apiKey?: string | null;
  code: string | null;
  consume: (code: string) => Promise<boolean>;
}): Promise<boolean> {
  const hasBearer = Boolean(input.auth && /^Bearer \S+$/.test(input.auth));
  const hasApiKey = Boolean(input.apiKey && /^\S+$/.test(input.apiKey));
  if (!hasBearer && !hasApiKey) return false;
  if (!input.code || !CLEANUP_CODE_PATTERN.test(input.code)) return false;
  try {
    return (await input.consume(input.code)) === true;
  } catch {
    return false;
  }
}
