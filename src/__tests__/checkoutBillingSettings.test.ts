/** ## Modification Guide: execute the actual checkout handler with synthetic route resolution; never calls Stripe. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as billingRequest from "../../supabase/functions/_shared/payments/billing-request";
import { billingClientIp } from "../../supabase/functions/_shared/payments/billing-ip";
import * as paymentErrors from "../../supabase/functions/_shared/payments/core/errors";
import * as constantTimeModule from "../../supabase/functions/_shared/constant-time";
import * as failureModule from "../../supabase/functions/_shared/failure";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";

function transpile(path: string, requireFn: (id: string) => unknown) {
  const source = readFileSync(path, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} as Record<string, unknown> };
  runInNewContext(compiled, {
    exports: mod.exports,
    module: mod,
    Request,
    Response,
    URL,
    Error,
    crypto,
    console: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    Deno: {
      env: { get: () => "synthetic-config" },
      serve: () => {},
    },
    require: requireFn,
  });
  return mod.exports;
}

function setup(missing = false) {
  let handler: ((req: Request) => Promise<Response>) | undefined;
  const createCheckout = vi.fn(async () => ({
    providerSessionId: "synthetic-session",
    presentation: { type: "redirect", url: "https://checkout.stripe.com/synthetic" },
  }));
  const routes: Record<string, { priceId: string; amountCents: number }> = {
    "subscription.home_chef:monthly": { priceId: "price_Config00", amountCents: 999 },
    "subscription.home_chef:annual": { priceId: "price_Config01", amountCents: 9900 },
    "subscription.pro_host:monthly": { priceId: "price_Config10", amountCents: 1999 },
    "subscription.pro_host:annual": { priceId: "price_Config11", amountCents: 19900 },
  };
  const db = {
    auth: {
      getUser: async () => ({
        data: { user: { id: OWNER_ID, email: "fixture@example.test" } },
        error: null,
      }),
    },
    rpc: vi.fn(async (name: string, args?: { p_kind?: string; p_cycle?: string | null }) => {
      if (name === "check_rate_limit") {
        return { data: [{ allowed: true }], error: null };
      }
      if (name === "resolve_checkout_route") {
        if (missing) return { data: [], error: null };
        const key = `${args?.p_kind}:${args?.p_cycle}`;
        const entry = routes[key];
        if (!entry) return { data: [], error: null };
        return {
          data: [
            {
              provider: "stripe",
              product_key: args?.p_kind,
              cycle: args?.p_cycle,
              amount_cents: entry.amountCents,
              currency: "USD",
              provider_price_id: entry.priceId,
              provider_product_id: "prod_Config",
              presentation_type: "redirect",
            },
          ],
          error: null,
        };
      }
      return { data: null, error: null };
    }),
    from: (table: string) => {
      const q = {
        select: () => q,
        insert: () => q,
        update: () => q,
        eq: () => q,
        in: () => q,
        maybeSingle: async () => ({ data: null, error: null }),
        single: async () => ({
          data: table === "payments" ? { id: PAYMENT_ID } : null,
          error: null,
        }),
      };
      return q;
    },
  };

  const corsMock = {
    buildCorsHeaders: () => ({}),
    resolveOrigin: () => "https://eatae.xyz",
  };

  const handlerExports = transpile("supabase/functions/create-checkout/handler.ts", (id) => {
    if (id.includes("cors")) return corsMock;
    if (id.includes("failure")) return failureModule;
    if (id.includes("core/errors")) return paymentErrors;
    throw new Error(`Unexpected handler import ${id}`);
  });

  const supabaseEnvExports = transpile(
    "supabase/functions/_shared/payments/supabase-env.ts",
    (id) => {
      if (id.includes("constant-time")) return constantTimeModule;
      throw new Error(`Unexpected supabase-env import ${id}`);
    }
  );

  const indexSource = readFileSync("supabase/functions/create-checkout/index.ts", "utf8");
  const indexCompiled = ts.transpileModule(indexSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

  runInNewContext(indexCompiled, {
    exports: {},
    Request,
    Response,
    URL,
    Error,
    crypto,
    console: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
    Deno: {
      env: { get: (key: string) => (key === "PAYMENT_LIVEMODE" ? "false" : "synthetic-config") },
      serve: (fn: typeof handler) => {
        handler = fn;
      },
    },
    require: (id: string) => {
      if (id.includes("supabase-js")) return { createClient: () => db };
      if (id.includes("supabase-env")) return supabaseEnvExports;
      if (id.includes("billing-request")) return billingRequest;
      if (id.includes("_shared/cors")) return { buildCorsHeaders: () => ({}) };
      if (id.includes("_shared/failure"))
        return {
          unhandledErrorResponse: () =>
            new Response(JSON.stringify({ code: "billing_unavailable", reference: "TEST000001" }), {
              status: 500,
            }),
        };
      if (id.includes("billing-ip")) return { billingClientIp };
      if (id.includes("paddle/client")) return { createPaddleApiClient: () => ({}) };
      if (id.includes("paddle/adapter"))
        return {
          PaddlePaymentAdapter: class {
            provider = "paddle";
            capabilities = new Set(["webhook", "checkout"]);
            checkout = { createCheckout };
          },
        };
      if (id.includes("stripe/client")) return { createStripeRestClient: () => ({}) };
      if (id.includes("stripe/adapter"))
        return {
          StripePaymentAdapter: class {
            provider = "stripe";
            capabilities = new Set(["webhook", "checkout"]);
            checkout = { createCheckout };
          },
        };
      if (id.includes("./handler")) return handlerExports;
      throw new Error(`Unexpected import ${id}`);
    },
  });
  if (!handler) throw new Error("missing checkout handler");
  return { handler, createCheckout, db };
}

describe("actual checkout uses server route resolution only", () => {
  for (const [index, tier] of ["home_chef", "pro_host"].entries())
    for (const [cycleIndex, billingCycle] of ["monthly", "annual"].entries())
      it(`${tier}/${billingCycle} ignores a client price and uses the server route`, async () => {
        const { handler, createCheckout, db } = setup();
        const response = await handler(
          new Request("http://localhost/checkout", {
            method: "POST",
            headers: { Authorization: "Bearer synthetic-token" },
            body: JSON.stringify({ tier, billingCycle, priceId: "price_ClientCannotChoose" }),
          })
        );
        expect(response.status).toBe(200);
        expect(createCheckout).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            providerPriceId: `price_Config${index}${cycleIndex}`,
          })
        );
        expect(db.rpc).toHaveBeenCalledWith(
          "resolve_checkout_route",
          expect.objectContaining({ p_kind: `subscription.${tier}`, p_cycle: billingCycle })
        );
      });

  it("missing route configuration fails before any checkout creation", async () => {
    const { handler, createCheckout } = setup(true);
    const response = await handler(
      new Request("http://localhost/checkout", {
        method: "POST",
        headers: { Authorization: "Bearer synthetic-token" },
        body: JSON.stringify({ tier: "home_chef", billingCycle: "monthly" }),
      })
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      code: "invalid_route_configuration",
      reference: expect.any(String),
    });
    expect(createCheckout).not.toHaveBeenCalled();
  });
});
