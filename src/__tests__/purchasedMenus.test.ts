/** ## Modification Guide: concrete lifecycle display boundaries; no hosted mutations. */
import { describe, expect, it } from "vitest";
import {
  isDeletedPurchase,
  remainingDays,
  purchasedMenuTitle,
  restoreErrorKey,
  type PurchasedMenu,
} from "@/lib/purchasedMenus";
const now = Date.parse("2026-10-30T03:00:00Z");
const receipt: PurchasedMenu = {
  id: "receipt",
  menu_id: "menu",
  amount_cents: 299,
  currency: "USD",
  created_at: "2026-10-01",
  menu_title_snapshot: "Original title",
  saved_menus: {
    menu_name: "Frost on Bough",
    carte_blanche_phrase: "Frost",
    status: "saved",
    deleted_at: null,
    purge_at: null,
  },
};
describe("purchased-menu lifecycle display", () => {
  it("detects a soft-deleted menu even when its purchase still has a menu_id", () => {
    expect(isDeletedPurchase(receipt)).toBe(false);
    expect(
      isDeletedPurchase({
        ...receipt,
        saved_menus: receipt.saved_menus ? { ...receipt.saved_menus, status: "deleted" } : null,
      })
    ).toBe(true);
  });
  it("permanently detached receipts remain deleted and retain their title", () => {
    const gone = { ...receipt, menu_id: null, saved_menus: null };
    expect(isDeletedPurchase(gone)).toBe(true);
    expect(purchasedMenuTitle(gone)).toBe("Original title");
  });
  it("paid thirty-day retention counts down to zero at expiry", () => {
    expect(remainingDays("2026-11-29T03:00:00Z", now)).toBe(30);
    expect(remainingDays("2026-10-31T02:59:59Z", now)).toBe(1);
    expect(remainingDays("2026-10-30T03:00:00Z", now)).toBe(0);
    expect(remainingDays("2026-10-29T03:00:00Z", now)).toBe(0);
  });
  it("missing deadlines never enable a restore", () => {
    expect(remainingDays(null, now)).toBeNull();
    expect(remainingDays("invalid", now)).toBeNull();
  });
  for (const [message, key] of [
    ["restore_expired", "restoreExpired"],
    ["restore_not_paid", "restoreNotPaid"],
    ["menu_not_found", "restoreNotFound"],
    ["Failed to fetch", "restoreFailed"],
  ])
    it(`maps ${message} without treating network failure as expiry`, () =>
      expect(restoreErrorKey({ message })).toBe(key));
});
