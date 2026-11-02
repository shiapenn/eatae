/** ## Modification Guide: executes the real customer-portal and resume-subscription handlers
 * with fake Stripe/auth only; asserts coded outcomes and that no portal session is created
 * for a subscription whose cancellation is already scheduled. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as state from "../../supabase/functions/_shared/payments/subscription-state";
import * as resumeCore from "../../supabase/functions/_shared/payments/subscription-resume";

type Handler = (request: Request) => Promise<Response>;
const scheduled = {
  id: "sub_1",
  customer: "cus_1",
  status: "active",
  cancel_at_period_end: true,
  cancel_at: 1796108149,
  items: { data: [{ id: "si_1", current_period_end: 1796108149 }] },
};

function load(
  file: string,
  stripe: Record<string, unknown>,
  users: Record<string, string>,
  row?: unknown,
  refunded: string[] = []
) {
  let handler: Handler | undefined;
  const capture = (fn: Handler) => {
    handler = fn;
  };
  const rowUpdates: unknown[] = [];
  const db = {
    auth: {
      getUser: async (token: string) =>
        users[token]
          ? {
              data: { user: { id: users[token], email: `${users[token]}@example.test` } },
              error: null,
            }
          : { data: { user: null }, error: { message: "bad" } },
    },
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: row ?? null, error: null }),
        update: (values: unknown) => {
          rowUpdates.push(values);
          return { eq: () => ({ eq: async () => ({ error: null }) }) };
        },
      };
      return chain;
    },
  };
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(compiled, {
    exports: {},
    Response,
    URL,
    JSON,
    Error,
    crypto: { randomUUID: () => "abcdef12-0000" },
    console: { log: vi.fn(), warn: vi.fn() },
    Deno: {
      serve: capture,
      env: {
        get: (key: string) => (key.endsWith("KEY") ? "fixture-key" : "https://fixture.example"),
      },
    },
    require: (id: string) => {
      if (id.includes("std@")) return { serve: capture };
      if (id.includes("stripe"))
        return {
          default: function FakeStripe() {
            return stripe;
          },
        };
      if (id.includes("supabase-js")) return { createClient: () => db };
      if (id.endsWith("cors.ts"))
        return { buildCorsHeaders: () => ({}), resolveOrigin: () => "https://eatae.xyz" };
      if (id.endsWith("subscription-state.ts")) return state;
      if (id.endsWith("subscription-resume.ts")) return resumeCore;
      if (id.endsWith("billing-settings.ts")) return { loadBillingSettings: async () => ({}) };
      if (id.endsWith("portal-selection.ts")) return { portalTargetPrice: () => "price_x" };
      if (id.endsWith("subscription-refund.ts"))
        return {
          subscriptionHasRefund: async (_db: unknown, sid: string) => refunded.includes(sid),
        };
      throw new Error(`Unexpected import ${id}`);
    },
  });
  if (!handler) throw new Error("handler unavailable");
  return { handler, rowUpdates };
}

const post = (body: unknown, token: string | null = "owner-token") =>
  new Request("https://fixture.example", {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      origin: "https://eatae.xyz",
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

function portalStripe(subscription: Record<string, unknown>) {
  return {
    customers: { list: vi.fn(async () => ({ data: [{ id: "cus_1" }] })) },
    subscriptions: { retrieve: vi.fn(async () => subscription) },
    billingPortal: { sessions: { create: vi.fn(async () => ({ url: "https://portal.test" })) } },
  };
}
const cancelBody = {
  returnUrl: "https://eatae.xyz/account/billing",
  flowType: "subscription_cancel",
  subscriptionId: "sub_1",
};

describe("customer-portal: repeated Cancel", () => {
  it("returns 409 cancellation_already_scheduled and creates no portal session", async () => {
    const stripe = portalStripe(scheduled);
    const { handler } = load("supabase/functions/customer-portal/index.ts", stripe, {
      "owner-token": "owner",
    });
    const res = await handler(post(cancelBody));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "cancellation_already_scheduled" });
    expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled();
  });
  it("first Cancel on a renewing subscription still opens the portal cancel flow", async () => {
    const stripe = portalStripe({ ...scheduled, cancel_at_period_end: false, cancel_at: null });
    const { handler } = load("supabase/functions/customer-portal/index.ts", stripe, {
      "owner-token": "owner",
    });
    const res = await handler(post(cancelBody));
    expect(res.status).toBe(200);
    expect(stripe.billingPortal.sessions.create).toHaveBeenCalledTimes(1);
  });
  it("Stripe failures return a coded 503 without the provider's raw message", async () => {
    const stripe = portalStripe({ ...scheduled, cancel_at_period_end: false, cancel_at: null });
    stripe.billingPortal.sessions.create.mockRejectedValue(new Error("raw stripe secret detail"));
    const { handler } = load("supabase/functions/customer-portal/index.ts", stripe, {
      "owner-token": "owner",
    });
    const res = await handler(post(cancelBody));
    const text = await res.text();
    expect(res.status).toBe(503);
    expect(JSON.parse(text)).toMatchObject({ code: "portal_unavailable" });
    expect(text).not.toContain("raw stripe");
  });
  it("plan change while cancellation is scheduled returns 409 resume_required", async () => {
    const stripe = portalStripe(scheduled);
    const { handler } = load("supabase/functions/customer-portal/index.ts", stripe, {
      "owner-token": "owner",
    });
    const res = await handler(
      post({
        ...cancelBody,
        flowType: "subscription_update",
        tier: "pro_host",
        billingCycle: "monthly",
      })
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "resume_required" });
    expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled();
  });
  it("missing sign-in is a coded 401", async () => {
    const { handler } = load(
      "supabase/functions/customer-portal/index.ts",
      portalStripe(scheduled),
      {}
    );
    const res = await handler(post(cancelBody, null));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "authentication_required" });
  });
});

describe("resume-subscription handler", () => {
  const ownRow = {
    tier: "home_chef",
    stripe_subscription_id: "sub_1",
    stripe_customer_id: "cus_1",
  };
  function resumeStripe(subscription: Record<string, unknown>) {
    let current = { ...subscription };
    return {
      subscriptions: {
        retrieve: vi.fn(async () => current),
        update: vi.fn(async (_id: string, params: Record<string, unknown>) => {
          current = {
            ...current,
            ...("cancel_at_period_end" in params ? { cancel_at_period_end: false } : {}),
            ...(params.cancel_at === "" ? { cancel_at: null } : {}),
          };
          return current;
        }),
      },
    };
  }
  it("owner resumes; the row is updated from Stripe's response; repeat is a 200 no-op", async () => {
    const stripe = resumeStripe(scheduled);
    const { handler, rowUpdates } = load(
      "supabase/functions/resume-subscription/index.ts",
      stripe,
      { "owner-token": "owner" },
      ownRow
    );
    const first = await handler(post({}));
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ code: "resumed", version: "phase10-v6" });
    expect(rowUpdates[0]).toMatchObject({ cancel_at_period_end: false, cancel_at: null });
    stripe.subscriptions.update.mockClear();
    const again = await handler(post({}));
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ code: "not_scheduled" });
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });
  it("refuses a client-named subscription (someone else's ID) and unauthenticated calls", async () => {
    const stripe = resumeStripe(scheduled);
    const { handler } = load(
      "supabase/functions/resume-subscription/index.ts",
      stripe,
      { "owner-token": "owner" },
      ownRow
    );
    const named = await handler(post({ subscriptionId: "sub_someone_else" }));
    expect(named.status).toBe(400);
    expect(await named.json()).toMatchObject({ code: "invalid_request" });
    const anon = await handler(post({}, null));
    expect(anon.status).toBe(401);
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });
  it("a subscription owned by another customer is refused with 403", async () => {
    const stripe = resumeStripe({ ...scheduled, customer: "cus_other" });
    const { handler } = load(
      "supabase/functions/resume-subscription/index.ts",
      stripe,
      { "owner-token": "owner" },
      ownRow
    );
    const res = await handler(post({}));
    expect(res.status).toBe(403);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });
  it("a refunded subscription is never resumed (409 subscription_refunded, no Stripe call)", async () => {
    const stripe = resumeStripe(scheduled);
    const { handler } = load(
      "supabase/functions/resume-subscription/index.ts",
      stripe,
      { "owner-token": "owner" },
      ownRow,
      ["sub_1"]
    );
    const res = await handler(post({}));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "subscription_refunded" });
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("customer-portal: refunded subscription", () => {
  it("offers no cancel or change-plan flow (409 subscription_refunded, no portal session)", async () => {
    const stripe = portalStripe({ ...scheduled, cancel_at_period_end: false, cancel_at: null });
    const { handler } = load(
      "supabase/functions/customer-portal/index.ts",
      stripe,
      { "owner-token": "owner" },
      undefined,
      ["sub_1"]
    );
    const res = await handler(post(cancelBody));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "subscription_refunded" });
    expect(stripe.billingPortal.sessions.create).not.toHaveBeenCalled();
  });
});
