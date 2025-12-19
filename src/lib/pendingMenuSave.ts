import type { GeneratedMenu, MenuInput } from "@/types/menu";

const KEY = "whateat_pending_menu_save_v1";

export type PendingMenuSavePayload = {
  menu: GeneratedMenu;
  input: MenuInput;
  createdAt: number;
};

export function setPendingMenuSave(payload: PendingMenuSavePayload) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function getPendingMenuSave(): PendingMenuSavePayload | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingMenuSavePayload>;

    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.menu || !parsed.input) return null;
    if (typeof parsed.createdAt !== "number") return null;

    return parsed as PendingMenuSavePayload;
  } catch {
    return null;
  }
}

export function clearPendingMenuSave() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore storage errors
  }
}
