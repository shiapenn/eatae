/** ## Modification Guide: test the real shared resolver; no client gates, styling or snapshot tests. */
import { describe, it, expect, vi } from "vitest";
import {
  createAccessResolver,
  AccessUnavailableError,
  type AccessRepository,
  type SubscriptionFacts,
  type PurchaseFacts,
} from "../../supabase/functions/_shared/resolver";
import type { SettingsRow } from "../../supabase/functions/_shared/settings";

const owner = "owner";
const menuId = "menu";
const now = Date.UTC(2026, 9, 24);
const settings = (subscription: boolean, pass: boolean) =>
  new Map<string, SettingsRow>([
    [
      "offers.subscription.enabled",
      { key: "offers.subscription.enabled", value: subscription, version: 1 },
    ],
    ["offers.menu_pass.enabled", { key: "offers.menu_pass.enabled", value: pass, version: 1 }],
  ]);
function repository(
  subscription: SubscriptionFacts | null = null,
  purchase: PurchaseFacts | null = null
): AccessRepository {
  return {
    menu: vi.fn(async () => ({
      id: menuId,
      ownerId: owner,
      isShared: true,
      status: "saved" as const,
    })),
    settings: vi.fn(async () => settings(true, true)),
    subscription: vi.fn(async () => subscription),
    purchase: vi.fn(async () => purchase),
  };
}
describe("resolver complete state × menu × offer matrix", () => {
  const users = ["guest", "free", "active", "trialing", "canceled", "past_due"] as const;
  const menus = ["own_unpurchased", "own_purchased", "other_shared", "other_private"] as const;
  const offers = [
    [true, true],
    [false, true],
    [true, false],
  ] as const;
  for (const state of users)
    for (const menu of menus)
      for (const [sub, pass] of offers) {
        it(`${state} / ${menu} / subscription=${sub}, pass=${pass}`, async () => {
          const userId = state === "guest" ? null : owner;
          const own = menu.startsWith("own") && state !== "guest";
          const subscription: SubscriptionFacts | null =
            state === "guest" || state === "free"
              ? null
              : {
                  tier: "home_chef",
                  status: state,
                  currentPeriodEnd: new Date(now + 86400000).toISOString(),
                };
          const purchase: PurchaseFacts | null =
            menu === "own_purchased" ? { userId: owner, menuId, status: "paid" } : null;
          const repo = repository(subscription, purchase);
          repo.menu = vi.fn(async () => ({
            id: menuId,
            ownerId: own ? owner : "someone_else",
            isShared: menu !== "other_private",
            status: "saved" as const,
          }));
          repo.settings = async () => settings(sub, pass);
          const access = await createAccessResolver(repo, () => now)(userId, menuId);
          const full =
            own &&
            (purchase?.status === "paid" || (sub && (state === "active" || state === "trialing")));
          expect(access.overview).toBe(own || menu !== "other_private");
          expect(access.recipe).toBe(full ? "full" : own ? "teaser" : "none");
          expect(access.pdf).toBe(full ? "clean" : "none");
          expect(access.pdfQuota).toBe(full ? (purchase ? "unlimited" : "tier") : "none");
          if (!own) {
            expect(repo.subscription).not.toHaveBeenCalled();
            expect(repo.purchase).not.toHaveBeenCalled();
          }
        });
      }
});
describe("resolver failure and identity boundaries", () => {
  for (const status of ["past_due", "canceled"] as const) {
    it(`${status} is free immediately, even with a future paid period; no grace logic`, async () => {
      const access = await createAccessResolver(
        repository({
          tier: "pro_host",
          status,
          currentPeriodEnd: new Date(now + 86400000).toISOString(),
        }),
        () => now
      )(owner, menuId);
      expect(access.tier).toBe("free");
      expect(access.recipe).toBe("teaser");
      expect(access.pdf).toBe("none");
    });
  }
  for (const status of ["active", "trialing"] as const) {
    it(`only current ${status} subscription grants subscriber access`, async () => {
      const access = await createAccessResolver(
        repository({ tier: "home_chef", status, currentPeriodEnd: null })
      )(owner, menuId);
      expect(access.recipe).toBe("full");
      expect(access.tier).toBe("home_chef");
    });
  }
  it("subscription toggle off grants no tier benefits and does not query subscription", async () => {
    const repo = repository({ tier: "pro_host", status: "active", currentPeriodEnd: null });
    repo.settings = async () => settings(false, true);
    const access = await createAccessResolver(repo)(owner, menuId);
    expect(access.recipe).toBe("teaser");
    expect(access.tier).toBe("free");
    expect(repo.subscription).not.toHaveBeenCalled();
  });
  it("honors existing Menu Pass while new Menu Pass sales are off", async () => {
    const repo = repository(null, { userId: owner, menuId, status: "paid" });
    repo.settings = async () => settings(true, false);
    expect((await createAccessResolver(repo)(owner, menuId)).pdfQuota).toBe("unlimited");
  });
  for (const status of ["pending", "refunded", "disputed", "failed"] as const) {
    it(`${status} purchase never grants recipes`, async () => {
      expect(
        (
          await createAccessResolver(repository(null, { userId: owner, menuId, status }))(
            owner,
            menuId
          )
        ).recipe
      ).toBe("teaser");
    });
  }
  for (const purchase of [
    { userId: "other", menuId, status: "paid" },
    { userId: owner, menuId: "other-menu", status: "paid" },
  ] as const) {
    it(`a purchase for ${purchase.userId}/${purchase.menuId} cannot unlock this owner/menu`, async () => {
      expect((await createAccessResolver(repository(null, purchase))(owner, menuId)).recipe).toBe(
        "teaser"
      );
    });
  }
  it("reads current subscription again after downgrade; never keeps creation-time access", async () => {
    const repo = repository({ tier: "pro_host", status: "active", currentPeriodEnd: null });
    const resolve = createAccessResolver(repo);
    expect((await resolve(owner, menuId)).recipe).toBe("full");
    repo.subscription = async () => ({
      tier: "pro_host",
      status: "canceled",
      currentPeriodEnd: null,
    });
    expect((await resolve(owner, menuId)).recipe).toBe("teaser");
  });
  it("elapsed subscription period revokes benefits even if its status has not reconciled", async () => {
    const repo = repository({
      tier: "home_chef",
      status: "active",
      currentPeriodEnd: new Date(now - 1).toISOString(),
    });
    expect((await createAccessResolver(repo, () => now)(owner, menuId)).recipe).toBe("teaser");
  });
  it("invalid period fails closed", async () => {
    expect(
      (
        await createAccessResolver(
          repository({ tier: "home_chef", status: "active", currentPeriodEnd: "invalid" })
        )(owner, menuId)
      ).recipe
    ).toBe("teaser");
  });
  it("free subscription row is never a paid entitlement", async () => {
    expect(
      (
        await createAccessResolver(
          repository({ tier: "free", status: "active", currentPeriodEnd: null })
        )(owner, menuId)
      ).recipe
    ).toBe("teaser");
  });
  for (const status of ["draft", "deleted"] as const) {
    it(`non-owner cannot read a ${status} menu even with is_shared`, async () => {
      const repo = repository();
      repo.menu = async () => ({ id: menuId, ownerId: owner, isShared: true, status });
      expect((await createAccessResolver(repo)("other", menuId)).overview).toBe(false);
    });
  }
  it("owner may read own draft but never deleted content", async () => {
    const repo = repository();
    repo.menu = async () => ({ id: menuId, ownerId: owner, isShared: false, status: "deleted" });
    expect((await createAccessResolver(repo)(owner, menuId)).recipe).toBe("none");
  });
  it("missing and mismatched menu IDs deny all content", async () => {
    const repo = repository();
    repo.menu = async () => null;
    expect((await createAccessResolver(repo)(owner, menuId)).overview).toBe(false);
    repo.menu = async () => ({ id: "different", ownerId: owner, isShared: true, status: "saved" });
    expect((await createAccessResolver(repo)(owner, menuId)).recipe).toBe("none");
  });
  for (const failing of ["menu", "settings", "subscription", "purchase"] as const) {
    it(`${failing} service failure throws unavailable instead of allowing content`, async () => {
      const repo = repository();
      repo[failing] = async () => {
        throw new Error("transport failure");
      };
      await expect(createAccessResolver(repo)(owner, menuId)).rejects.toBeInstanceOf(
        AccessUnavailableError
      );
    });
  }
  it("missing settings cannot fall back to code constants", async () => {
    const repo = repository();
    repo.settings = async () => new Map();
    await expect(createAccessResolver(repo)(owner, menuId)).rejects.toBeInstanceOf(
      AccessUnavailableError
    );
  });
  it("both offers off is invalid even if a cached client thinks the owner is subscribed", async () => {
    const repo = repository({ tier: "pro_host", status: "active", currentPeriodEnd: null });
    repo.settings = async () => settings(false, false);
    await expect(createAccessResolver(repo)(owner, menuId)).rejects.toBeInstanceOf(
      AccessUnavailableError
    );
  });
});
