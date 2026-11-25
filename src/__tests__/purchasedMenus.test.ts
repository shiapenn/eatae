/** ## Modification Guide: concrete lifecycle display boundaries; no hosted mutations. */
import { describe, expect, it } from "vitest";
import {
  isDeletedPurchase,
  remainingDays,
  purchasedMenuTitle,
  restoreErrorKey,
  purchaseDate,
  purchaseAmount,
  purchaseRefundDetails,
  validReceiptUrl,
  type PurchasedMenu,
} from "@/lib/purchasedMenus";
const now = Date.parse("2026-10-30T03:00:00Z");
const receipt: PurchasedMenu = {
  id: "receipt",
  status: "paid",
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
  it("only explicit refund timestamps are dates; purchase/update times are not refund facts", () => {
    expect(purchaseRefundDetails({ ...receipt, status: "refunded" }, "en")).toEqual({
      amount: null,
      date: null,
    });
    expect(
      purchaseRefundDetails(
        {
          ...receipt,
          status: "refunded",
          refunded_amount_cents: 149,
          refunded_at: "2026-11-02T05:00:00Z",
        },
        "en"
      )
    ).toEqual({ amount: "$1.49", date: "November 2, 2026" });
  });
  it("zero refund is not missing, and invalid amounts/timestamps never become facts", () => {
    expect(
      purchaseRefundDetails({ ...receipt, status: "refunded", refunded_amount_cents: 0 }, "en")
        .amount
    ).toBe("$0.00");
    for (const cents of [null, undefined, NaN, Infinity, -1, 300, 1.5])
      expect(
        purchaseRefundDetails(
          { ...receipt, status: "refunded", refunded_amount_cents: cents, refunded_at: "invalid" },
          "en"
        )
      ).toEqual({ amount: null, date: null });
  });
  it("a disputed payment never invents refund details", () => {
    expect(
      purchaseRefundDetails(
        {
          ...receipt,
          status: "disputed",
          refunded_amount_cents: 299,
          refunded_at: "2026-11-02T05:00:00Z",
        },
        "en"
      )
    ).toEqual({ amount: null, date: null });
  });
  it("formats purchase dates exactly for EN and ZH", () => {
    expect(purchaseDate("2026-10-30T12:00:00Z", "en")).toBe("October 30, 2026");
    expect(purchaseDate("2026-10-30T12:00:00Z", "zh")).toBe("2026年10月30日");
  });
  it("uses actual cents and currency rather than a fixed Menu Pass price", () => {
    expect(purchaseAmount(299, "USD", "en")).toBe("$2.99");
    expect(purchaseAmount(450, "EUR", "en")).toBe("€4.50");
  });
  it("receipt navigation accepts credential-free HTTPS URLs (including Paddle S3 invoice links) and rejects non-HTTPS or credentialed URLs", () => {
    expect(validReceiptUrl("https://pay.stripe.com/receipts/test")).toBe(true);
    expect(
      validReceiptUrl(
        "https://s3.us-east-1.amazonaws.com/paddle-sandbox-invoice-service-pdfs/invoices/12345/550e8400-e29b-41d4-a716-446655440000/invoice_1_Eatae.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&response-content-disposition=attachment"
      )
    ).toBe(true);
    expect(validReceiptUrl("javascript:alert(1)")).toBe(false);
    expect(validReceiptUrl("http://pay.stripe.com/receipts/test")).toBe(false);
    expect(validReceiptUrl("https://user:pass@stripe.com")).toBe(false);
  });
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
