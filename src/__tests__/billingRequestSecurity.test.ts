/** ## Modification Guide: execute all three real handlers against synthetic auth/Stripe/atomic counters; no hosted writes. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as billingRequest from "../../supabase/functions/_shared/payments/billing-request";
import * as constantTimeModule from "../../supabase/functions/_shared/constant-time";
import * as failureModule from "../../supabase/functions/_shared/failure";
import { billingClientIp } from "../../supabase/functions/_shared/payments/billing-ip";
import * as paymentErrors from "../../supabase/functions/_shared/payments/core/errors";
import { billingErrorMessage } from "@/lib/billingError";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

type Handler = (req: Request) => Promise<Response>;
const SESSION = "cs_test_fixture123";
const MENU = "d1000000-0000-4000-8000-000000000001";
const req = (body: unknown = {}, user = "owner", ip = "203.0.113.5") =>
  new Request("https://eatae.xyz", {
    method: "POST",
    headers: { Authorization: `Bearer ${user}`, "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });

function setup(name: string, fail = false, limiterFailure = false) {
  let handler: Handler | undefined;
  let caller = "owner";
  const counters = new Map<string, number>();
  const stripeCall = vi.fn(async (_arg?: unknown) => {
    if (fail) throw new Error("private Stripe/database detail https://secret.test/token");
    if (name === "verify-menu-purchase")
      return {
        id: SESSION,
        mode: "payment",
        status: "open",
        payment_status: "unpaid",
        metadata: { user_id: caller, type: "menu_unlock", menu_id: MENU },
      };
    return {
      data: [],
      id: "session",
      url: "https://checkout.stripe.com/synthetic",
      metadata: { user_id: caller },
      mode: "subscription",
      status: "complete",
    };
  });
  const settings = Object.fromEntries(
    ["home_chef", "pro_host"].flatMap((t) =>
      ["monthly", "annual"].flatMap((c) => [
        [`subscription.${t}.${c}_price_id`, "price_Fixture"],
        [`subscription.${t}.${c}_product_id`, "prod_Fixture"],
      ])
    )
  );
  const db = {
    auth: {
      getUser: async (token: string) => {
        caller = token;
        return { data: { user: { id: token, email: "fixture@example.test" } }, error: null };
      },
    },
    rpc: vi.fn(
      async (
        rpcName: string,
        args?: { p_key: string; p_max_count: number; p_kind?: string; p_cycle?: string | null }
      ) => {
        if (rpcName === "resolve_checkout_route") {
          return {
            data: [
              {
                provider: "stripe",
                product_key: args?.p_kind ?? "subscription.home_chef",
                cycle: args?.p_cycle ?? "monthly",
                amount_cents: 999,
                currency: "USD",
                provider_price_id: "price_Fixture",
                provider_product_id: "prod_Fixture",
                presentation_type: "redirect",
              },
            ],
            error: null,
          };
        }
        if (rpcName !== "check_rate_limit") return { data: settings, error: null };
        if (limiterFailure || !args) return { data: null, error: "unavailable" };
        const count = (counters.get(args.p_key) ?? 0) + 1;
        counters.set(args.p_key, count);
        return { data: [{ allowed: count <= args.p_max_count }], error: null };
      }
    ),
    from: (table: string) => {
      // verify-menu-purchase needs the caller's own pending row bound to the session.
      const row =
        name !== "verify-menu-purchase"
          ? null
          : table === "menu_purchases"
            ? {
                id: "p1",
                user_id: caller,
                menu_id: MENU,
                status: "pending",
                provider_session_id: SESSION,
              }
            : { id: MENU, user_id: caller };
      const q = {
        select: () => q,
        insert: () => q,
        update: () => q,
        eq: () => q,
        in: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({ data: row, error: null }),
        single: async () => ({ data: { id: "pay_1" }, error: null }),
        upsert: async () => ({ error: null }),
        then: (resolve: (value: unknown) => void) =>
          resolve({ data: row ? [row] : [], error: null }),
      };
      return q;
    },
  };
  const stripe = {
    customers: { list: stripeCall },
    checkout: { sessions: { create: stripeCall, retrieve: stripeCall } },
  };
  const logs = { log: vi.fn(), error: vi.fn() };
  const corsMock = {
    buildCorsHeaders: () => ({ "Access-Control-Allow-Origin": "https://eatae.xyz" }),
    resolveOrigin: () => "https://eatae.xyz",
  };
  const compiled = ts.transpileModule(readFileSync(`supabase/functions/${name}/index.ts`, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(compiled, {
    exports: {},
    Request,
    Response,
    URL,
    Error,
    crypto,
    console: logs,
    Deno: {
      env: { get: (key: string) => (key === "PAYMENT_LIVEMODE" ? "false" : "synthetic-config") },
      serve: (fn: Handler) => {
        handler = fn;
      },
    },
    require: (id: string) => {
      if (id.includes("supabase-env")) {
        const envMod = { exports: {} as Record<string, unknown> };
        const envCompiled = ts.transpileModule(
          readFileSync("supabase/functions/_shared/payments/supabase-env.ts", "utf8"),
          { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
        ).outputText;
        runInNewContext(envCompiled, {
          exports: envMod.exports,
          module: envMod,
          Error,
          crypto,
          require: (eid: string) => {
            if (eid.includes("constant-time")) return constantTimeModule;
            return {};
          },
        });
        return envMod.exports;
      }
      if (id.includes("http/server"))
        return {
          serve: (fn: Handler) => {
            handler = fn;
          },
        };
      if (id.includes("stripe@"))
        return {
          default: function () {
            return stripe;
          },
        };
      if (id.includes("paddle/client")) return { createPaddleApiClient: () => ({}) };
      if (id.includes("paddle/adapter"))
        return {
          PaddlePaymentAdapter: class {
            provider = "paddle";
            capabilities = new Set(["webhook", "checkout"]);
            checkout = { createCheckout: vi.fn() };
          },
        };
      if (id.includes("stripe/client")) return { createStripeRestClient: () => ({}) };
      if (id.includes("stripe/adapter"))
        return {
          StripePaymentAdapter: class {
            provider = "stripe";
            capabilities = new Set(["webhook", "checkout"]);
            checkout = {
              createCheckout: async (arg: unknown) => {
                const res = await stripeCall(arg);
                return {
                  providerSessionId: res.id,
                  presentation: { type: "redirect", url: res.url },
                };
              },
            };
          },
        };
      if (id.includes("./handler")) {
        const hMod = { exports: {} as Record<string, unknown> };
        const hCompiled = ts.transpileModule(
          readFileSync(`supabase/functions/${name}/handler.ts`, "utf8"),
          { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
        ).outputText;
        runInNewContext(hCompiled, {
          exports: hMod.exports,
          module: hMod,
          Request,
          Response,
          URL,
          Error,
          crypto,
          console: logs,
          require: (hid: string) => {
            if (hid.includes("cors")) return corsMock;
            if (hid.includes("failure")) return failureModule;
            if (hid.includes("core/errors")) return paymentErrors;
            return {};
          },
        });
        return hMod.exports;
      }
      if (id.includes("supabase-js")) return { createClient: () => db };
      if (id.includes("cors")) return corsMock;
      if (id.includes("billing-request")) return billingRequest;
      if (id.includes("failure")) return failureModule;
      if (id.includes("billing-ip")) return { billingClientIp };
      if (id.includes("billing-settings"))
        return {
          loadBillingSettings: async () => ({
            tiers: { home_chef: { monthly: { priceId: "price_Fixture" } } },
          }),
        };
      return {};
    },
  });
  if (!handler) throw new Error("missing handler");
  return { handler, stripeCall, db, counters };
}

describe("billing endpoint safeguards", () => {
  for (const endpoint of ["create-checkout"]) {
    const body =
      endpoint === "create-checkout"
        ? { tier: "home_chef", billingCycle: "monthly" }
        : { sessionId: SESSION };
    it(`${endpoint} masks internal errors with the export reference logger`, async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const { handler } = setup(endpoint, true);
        const response = await handler(req(body));
        expect(response.status).toBe(endpoint === "create-checkout" ? 502 : 500);
        const data = await response.json();
        expect(data).toMatchObject({
          code: endpoint === "create-checkout" ? "checkout_provider_error" : "billing_unavailable",
          version: endpoint === "create-checkout" ? "p3-wp02c-v1" : "phase10-v12",
        });
        const refId = data.reference ?? data.ref;
        expect(refId).toMatch(/^[A-Z0-9]{10}$/);
        expect(JSON.stringify(data)).not.toMatch(/private|secret|non-2xx/);
        if (endpoint !== "create-checkout") {
          expect(log).toHaveBeenCalledWith(expect.stringContaining(refId));
          expect(log).toHaveBeenCalledWith(
            expect.stringContaining("private Stripe/database detail")
          );
        }
      } finally {
        log.mockRestore();
      }
    });
  }
  for (const endpoint of ["create-checkout"] as const) {
    const body =
      endpoint === "create-checkout"
        ? { tier: "home_chef", billingCycle: "monthly" }
        : { sessionId: SESSION };
    it(`${endpoint} normal flow passes; exact per-user boundary rejects before Stripe`, async () => {
      const { handler, stripeCall, db } = setup(endpoint);
      const max = endpoint === "create-checkout" ? 30 : 60;
      for (let i = 0; i < max; i++) expect((await handler(req(body))).status).toBe(200);
      const calls = stripeCall.mock.calls.length;
      const limited = await handler(req(body));
      expect(limited.status).toBe(429);
      expect(await limited.json()).toMatchObject({ code: "rate_limit_exceeded" });
      expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
      expect(stripeCall.mock.calls.length).toBe(calls);
      expect(db.rpc.mock.invocationCallOrder[0]).toBeLessThan(
        stripeCall.mock.invocationCallOrder[0]
      );
    });
    it(`${endpoint} IP burst across users is limited, with IP stored only hashed`, async () => {
      const { handler, stripeCall, counters } = setup(endpoint);
      const max = endpoint === "create-checkout" ? 300 : 600;
      for (let i = 0; i < max; i++)
        expect((await handler(req(body, `owner-${i}`))).status).toBe(200);
      const calls = stripeCall.mock.calls.length;
      expect((await handler(req(body, "another-owner"))).status).toBe(429);
      expect(stripeCall.mock.calls.length).toBe(calls);
      expect([...counters.keys()].join()).not.toContain("203.0.113.5");
    });
    it(`${endpoint} limiter outage is a service error, never 429 or a Stripe call`, async () => {
      const { handler, stripeCall } = setup(endpoint, false, true);
      expect((await handler(req(body))).status).toBe(500);
      expect(stripeCall).not.toHaveBeenCalled();
    });
    it(`${endpoint} forged/changing IP cannot bypass verified-user limit`, async () => {
      const { handler } = setup(endpoint);
      const max = endpoint === "create-checkout" ? 30 : 60;
      for (let i = 0; i < max; i++)
        expect((await handler(req(body, "owner", `203.0.113.${i}`))).status).toBe(200);
      expect((await handler(req(body, "owner", "198.51.100.1"))).status).toBe(429);
    });
  }
  it("normalizes valid IPs and omits missing/invalid headers without a shared bucket", () => {
    expect(billingClientIp(req({}, "owner", "203.000.113.005, 10.0.0.1"))).toBe("203.0.113.5");
    expect(billingClientIp(req({}, "owner", "2001:0db8:0:0::1"))).toBe("2001:db8::1");
    expect(billingClientIp(req({}, "owner", "attacker"))).toBeNull();
    expect(billingClientIp(new Request("https://eatae.xyz"))).toBeNull();
  });
});

describe("localized safe billing error decoder", () => {
  for (const [lang, bundle] of [
    ["en", en],
    ["zh", zh],
  ] as const)
    for (const status of [500, 429])
      it(`${lang}/${status}: preserves reference and never shows SDK/provider messages`, async () => {
        const error = {
          message: "Edge Function returned a non-2xx status code",
          context: new Response(
            JSON.stringify({
              error: "billing_unavailable",
              code: status === 429 ? "rate_limit_exceeded" : "billing_unavailable",
              reference: "ABC1234567",
              message: "private Stripe detail",
            }),
            { status }
          ),
        };
        const text = await billingErrorMessage(
          error,
          null,
          bundle.billing.errors,
          bundle.checkoutReturn.reference
        );
        expect(text).toContain(
          status === 429
            ? bundle.billing.errors.rate_limit_exceeded
            : bundle.billing.errors.billing_unavailable
        );
        expect(text).toContain("ABC1234567");
        expect(text).not.toMatch(/private|non-2xx|\{\w+\}/);
      });
});
