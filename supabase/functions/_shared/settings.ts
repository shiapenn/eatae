/**
 * ## Modification Guide
 * Design/copy: app_settings rows, no hardcoded monetization fallbacks.
 * Logic: adapter is runtime-independent for unit tests; checkout bypasses cache.
 * Data: service client's app_settings reader; timeout/error always fails closed.
 */
export interface SettingsRow {
  key: string;
  value: unknown;
  version: number;
}
export class SettingsUnavailableError extends Error {}
export function createSettingsReader(
  load: () => Promise<SettingsRow[]>,
  now: () => number = Date.now,
  ttlMs = 45000
) {
  let cache: Map<string, SettingsRow> | undefined;
  let expires = 0;
  return async (fresh = false): Promise<Map<string, SettingsRow>> => {
    if (!fresh && cache && now() < expires) return cache;
    try {
      const rows = await load();
      if (!rows.length || rows.some((row) => !row.key || !Number.isInteger(row.version)))
        throw new Error("Malformed settings");
      cache = new Map(rows.map((row) => [row.key, row]));
      expires = now() + ttlMs;
      return cache;
    } catch {
      cache = undefined;
      expires = 0;
      throw new SettingsUnavailableError("Settings temporarily unavailable");
    }
  };
}
export function requiredSetting<T>(
  settings: Map<string, SettingsRow>,
  key: string,
  guard: (value: unknown) => value is T
): T {
  const row = settings.get(key);
  if (!row || !guard(row.value))
    throw new SettingsUnavailableError(`Missing or invalid setting: ${key}`);
  return row.value;
}
