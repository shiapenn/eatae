/** ## Modification Guide: actual runtime-independent HTTP handlers; all authority and storage are synthetic. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  purchaseManagementHandler,
  type ManagementDependencies,
} from "../../supabase/functions/_shared/payments/purchase-management";

const owner = "a1000000-0000-4000-8000-000000000001";
const menu = "b1000000-0000-4000-8000-000000000001";
const purchase = "c1000000-0000-4000-8000-000000000001";
let deps: ManagementDependencies;
const request = (body: unknown) =>
  new Request("https://app.test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  deps = {
    authenticate: vi.fn(async () => owner),
    findPaidPurchase: vi.fn(async () => ({
      provider: "stripe",
      provider_session_id: "fixture-session",
    })),
    receipt: vi.fn(async () => "https://pay.stripe.com/receipts/fixture"),
    findMenu: vi.fn(async () => ({ id: menu, user_id: owner, status: "deleted" })),
    deleteMenu: vi.fn(async () => true),
    storage: {
      list: vi.fn(async () => ({ data: [{ name: "export.pdf", id: "file" }], error: null })),
      remove: vi.fn(async () => ({ error: null })),
    },
    warn: vi.fn(),
  };
});
describe("owner-only purchase management", () => {
  for (const kind of ["receipt", "delete"] as const) {
    it(`${kind} rejects anonymous users without reading or deleting`, async () => {
      deps.authenticate = vi.fn(async () => null);
      expect(
        (
          await purchaseManagementHandler(
            kind,
            deps
          )(request({ menuId: menu, purchaseId: purchase }))
        ).status
      ).toBe(401);
      expect(deps.findMenu).not.toHaveBeenCalled();
      expect(deps.findPaidPurchase).not.toHaveBeenCalled();
      expect(deps.deleteMenu).not.toHaveBeenCalled();
    });
    it(`${kind} rejects malformed IDs`, async () => {
      expect(
        (await purchaseManagementHandler(kind, deps)(request({ menuId: "../", purchaseId: "../" })))
          .status
      ).toBe(400);
    });
  }
  it("receipt scopes paid lookup to verified owner and returns only ephemeral URL", async () => {
    const result = await purchaseManagementHandler(
      "receipt",
      deps
    )(request({ purchaseId: purchase, userId: "attacker" }));
    expect(deps.findPaidPurchase).toHaveBeenCalledWith(purchase, owner);
    expect(await result.json()).toEqual({
      receipt_url: "https://pay.stripe.com/receipts/fixture",
      version: "phase10-v1",
    });
    expect(deps.deleteMenu).not.toHaveBeenCalled();
  });
  it("foreign or unpaid purchase cannot read Stripe", async () => {
    deps.findPaidPurchase = vi.fn(async () => null);
    expect(
      (await purchaseManagementHandler("receipt", deps)(request({ purchaseId: purchase }))).status
    ).toBe(404);
    expect(deps.receipt).not.toHaveBeenCalled();
  });
  it("a paid purchase with no charge receipt returns null", async () => {
    deps.receipt = vi.fn(async () => null);
    expect(
      await (
        await purchaseManagementHandler("receipt", deps)(request({ purchaseId: purchase }))
      ).json()
    ).toMatchObject({ receipt_url: null });
  });
  it("foreign owner cannot remove any files or menus", async () => {
    deps.findMenu = vi.fn(async () => ({ id: menu, user_id: "other", status: "deleted" }));
    expect(
      (await purchaseManagementHandler("delete", deps)(request({ menuId: menu }))).status
    ).toBe(404);
    expect(deps.storage.list).not.toHaveBeenCalled();
    expect(deps.deleteMenu).not.toHaveBeenCalled();
  });
  it("non-deleted owner menu is rejected", async () => {
    deps.findMenu = vi.fn(async () => ({ id: menu, user_id: owner, status: "saved" }));
    expect(
      (await purchaseManagementHandler("delete", deps)(request({ menuId: menu }))).status
    ).toBe(409);
    expect(deps.deleteMenu).not.toHaveBeenCalled();
  });
  it("deletes only exact mapped menu exports before conditional owner deletion", async () => {
    const result = await purchaseManagementHandler("delete", deps)(request({ menuId: menu }));
    expect(deps.storage.list).toHaveBeenCalledWith(`${owner}/${menu}`, expect.any(Object));
    expect(deps.storage.remove).toHaveBeenCalledExactlyOnceWith([`${owner}/${menu}/export.pdf`]);
    expect(deps.deleteMenu).toHaveBeenCalledExactlyOnceWith(menu, owner);
    expect(await result.json()).toMatchObject({ state: "deleted" });
  });
  for (const operation of ["list", "remove"] as const)
    it(`storage ${operation} failure never blocks deletion`, async () => {
      if (operation === "list")
        deps.storage.list = vi.fn(async () => ({ data: null, error: "unavailable" }));
      else deps.storage.remove = vi.fn(async () => ({ error: "unavailable" }));
      expect(
        (await purchaseManagementHandler("delete", deps)(request({ menuId: menu }))).status
      ).toBe(200);
      expect(deps.deleteMenu).toHaveBeenCalledOnce();
      expect(deps.warn).toHaveBeenCalledWith("menu_export_cleanup_failed_continuing_delete");
    });
  it("already absent menu is an idempotent no-op", async () => {
    deps.findMenu = vi.fn(async () => null);
    expect(
      (await purchaseManagementHandler("delete", deps)(request({ menuId: menu }))).status
    ).toBe(200);
    expect(deps.deleteMenu).not.toHaveBeenCalled();
  });
  it("concurrent restore prevents conditional deletion and returns conflict", async () => {
    deps.deleteMenu = vi.fn(async () => false);
    expect(
      (await purchaseManagementHandler("delete", deps)(request({ menuId: menu }))).status
    ).toBe(409);
  });
  it("lookup outage never masquerades as an absent menu", async () => {
    deps.findMenu = vi.fn(async () => {
      throw new Error("unavailable");
    });
    expect(
      (await purchaseManagementHandler("delete", deps)(request({ menuId: menu }))).status
    ).toBe(503);
    expect(deps.deleteMenu).not.toHaveBeenCalled();
  });
});
