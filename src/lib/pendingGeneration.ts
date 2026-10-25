/**
 * ## Modification Guide
 * Design: local form state only, never an entitlement or authentication source.
 * Logic: keep the ID until success/cancel; all tabs replay the same server request.
 * Data: localStorage resume envelope and generate-menu's server idempotency contract.
 */
import type { MenuInput } from "@/types/menu";
export const PENDING_GENERATION_KEY = "eatae_generation_request_v1";
export const PENDING_CLONE_KEY = "eatae_shared_save_v1";
export interface PendingGeneration {
  requestId: string;
  input: MenuInput;
  createdAt: number;
}
export function readPendingGeneration(): PendingGeneration | null {
  try {
    const value = JSON.parse(localStorage.getItem(PENDING_GENERATION_KEY) ?? "null");
    if (
      !value ||
      typeof value.requestId !== "string" ||
      typeof value.createdAt !== "number" ||
      !value.input ||
      typeof value.input.location !== "string"
    )
      return null;
    return value as PendingGeneration;
  } catch {
    return null;
  }
}
export function writePendingGeneration(input: MenuInput): PendingGeneration {
  const existing = readPendingGeneration();
  if (existing && JSON.stringify(existing.input) === JSON.stringify(input)) return existing;
  const pending = { requestId: crypto.randomUUID(), input, createdAt: Date.now() };
  localStorage.setItem(PENDING_GENERATION_KEY, JSON.stringify(pending));
  return pending;
}
export function clearPendingGeneration(requestId: string) {
  if (readPendingGeneration()?.requestId === requestId)
    localStorage.removeItem(PENDING_GENERATION_KEY);
}
