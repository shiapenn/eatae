/**
 * ## Modification Guide
 * Policy: exports.retention_days is authoritative (1–90); no schedule is created.
 * Logic: mapped age-expired OR orphan files, created_at only; dry-run defaults on.
 * Data: Storage metadata and fresh menu reads; list/lookup errors fail closed.
 */
import {
  exportPathMenu,
  listExportObjectMetadata,
  orphanExportObjects,
  type ExportStorage,
} from "./menu-export-cleanup.ts";
import { requiredSetting, type SettingsRow } from "./settings.ts";

export function exportRetentionDays(settings: Map<string, SettingsRow>): number {
  return requiredSetting(
    settings,
    "exports.retention_days",
    (value): value is number =>
      typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 90
  );
}
export interface RemovalCandidate {
  path: string;
  created_at: string | null;
  reason: "age" | "orphan" | "age_and_orphan";
}
export async function runExportCleanup(
  deps: {
    storage: ExportStorage;
    existingMenus: (ids: string[]) => Promise<Set<string>>;
    settings: Map<string, SettingsRow>;
    now?: () => number;
  },
  dryRun = true
) {
  const retentionDays = exportRetentionDays(deps.settings);
  const cutoffMs = (deps.now ?? Date.now)() - retentionDays * 86400000;
  const cutoff = new Date(cutoffMs).toISOString();
  async function scan() {
    const objects = await listExportObjectMetadata(deps.storage);
    const orphan = await orphanExportObjects(
      objects.map((o) => o.path),
      deps.existingMenus
    );
    const orphanPaths = new Set(orphan.orphanPaths);
    const wouldRemove: RemovalCandidate[] = [];
    let skippedInvalidAge = 0;
    for (const object of objects) {
      if (!exportPathMenu(object.path)) continue;
      const created = object.created_at ? Date.parse(object.created_at) : NaN;
      const expired = Number.isFinite(created) && created < cutoffMs;
      const absent = orphanPaths.has(object.path);
      if (!Number.isFinite(created)) skippedInvalidAge++;
      if (expired || absent)
        wouldRemove.push({
          ...object,
          reason: expired && absent ? "age_and_orphan" : expired ? "age" : "orphan",
        });
    }
    return {
      scanned: objects.length,
      skippedUnmapped: orphan.skippedUnmapped,
      skippedInvalidAge,
      wouldRemove,
    };
  }
  const first = await scan();
  // Explicit deletion re-lists metadata and rechecks existence before any write.
  const final = dryRun ? first : await scan();
  let removed = 0;
  const failedPaths: string[] = [];
  if (!dryRun)
    for (const object of final.wouldRemove) {
      try {
        const { error } = await deps.storage.remove([object.path]);
        if (error) failedPaths.push(object.path);
        else removed++;
      } catch {
        failedPaths.push(object.path);
      }
    }
  return {
    dryRun,
    retentionDays,
    cutoff,
    ...final,
    candidates: final.wouldRemove.length,
    removed,
    failed: failedPaths.length,
    failedPaths,
  };
}
