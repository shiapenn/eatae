/** ## Modification Guide: execute the actual checkout handler with synthetic billing settings; never calls Stripe. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { loadBillingSettings } from "../../supabase/functions/_shared/payments/billing-settings";
import * as billingRequest from "../../supabase/functions/_shared/payments/billing-request";
import { billingClientIp } from "../../supabase/functions/_shared/payments/billing-ip";

function setup(missing = false) {
  let handler: ((req: Request) => Promise<Response>) | undefined;
  const create = vi.fn(async () => ({
    id: "synthetic-session",
    url: "https://checkout.stripe.com/synthetic",
  }));
  const settings: Record<string, string> = {};
  for (const [index, tier] of ["home_chef", "pro_host"].entries())
    for (const [cycleIndex, cycle] of ["monthly", "annual"].entries()) {
      settings[`subscription.${tier}.${cycle}_price_id`] = `price_Config${index}${cycleIndex}`;
      settings[`subscription.${tier}.${cycle}_product_id`] = `prod_Config${index}`;
    }
  if (missing) delete settings["subscription.home_chef.monthly_price_id"];
  const db = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "owner", email: "fixture@example.test" } },
        error: null,
      }),
    },
    rpc: vi.fn(async (name: string) => ({
      data: name === "check_rate_limit" ? [{ allowed: true }] : settings,
      error: null,
    })),
  };
  class StripeMock {
    customers = { list: async () => ({ data: [] }) };
    checkout = { sessions: { create } };
  }
  const source = readFileSync("supabase/functions/create-checkout/index.ts", "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(compiled, {
    exports: {},
    Request,
    Response,
    Error,
    crypto,
    console: { log: vi.fn(), error: vi.fn() },
    Deno: { env: { get: () => "synthetic-config" } },
    require: (id: string) => {
      if (id.includes("http/server"))
        return {
          serve: (fn: typeof handler) => {
            handler = fn;
          },
        };
      if (id.includes("stripe@")) return { default: StripeMock };
      if (id.includes("supabase-js")) return { createClient: () => db };
      if (id.includes("cors"))
        return { buildCorsHeaders: () => ({}), resolveOrigin: () => "https://eatae.xyz" };
      if (id.includes("billing-settings")) return { loadBillingSettings };
      if (id.includes("billing-request")) return billingRequest;
      if (id.includes("billing-ip")) return { billingClientIp };
      throw new Error(`Unexpected import ${id}`);
    },
  });
  if (!handler) throw new Error("missing checkout handler");
  return { handler, create, db };
}
describe("actual checkout uses settings only", () => {
  for (const [index, tier] of ["home_chef", "pro_host"].entries())
    for (const [cycleIndex, billingCycle] of ["monthly", "annual"].entries())
      it(`${tier}/${billingCycle} ignores a client price and uses the server setting`, async () => {
        const { handler, create, db } = setup();
        const response = await handler(
          new Request("http://localhost/checkout", {
            method: "POST",
            headers: { Authorization: "Bearer synthetic-token" },
            body: JSON.stringify({ tier, billingCycle, priceId: "price_ClientCannotChoose" }),
          })
        );
        expect(response.status).toBe(200);
        expect(create).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            line_items: [{ price: `price_Config${index}${cycleIndex}`, quantity: 1 }],
          })
        );
        expect(db.rpc).toHaveBeenCalledWith("get_stripe_billing_config");
      });
  it("missing billing settings fails before any checkout creation", async () => {
    const { handler, create } = setup(true);
    const response = await handler(
      new Request("http://localhost/checkout", {
        method: "POST",
        headers: { Authorization: "Bearer synthetic-token" },
        body: JSON.stringify({ tier: "home_chef", billingCycle: "monthly" }),
      })
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: "billing_unavailable",
      reference: expect.any(String),
    });
    expect(create).not.toHaveBeenCalled();
  });
});
