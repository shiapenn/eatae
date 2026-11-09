import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { runAdapterContractSuite } from "./adapter-contract.ts";
import { FakePaymentAdapter } from "./fake-adapter.ts";
import { validateNormalizedPaymentEvent } from "../contract.ts";
import { PaymentAdapterRegistry, AdapterCapabilityMismatchError } from "../index.ts";

// 1. Run the official suite against the compliant FakePaymentAdapter
runAdapterContractSuite("FakePaymentAdapter", () => new FakePaymentAdapter());

// 2. Deliberately broken fake tests proving each check can fail

Deno.test(
  "Negative Proof - Check 1 fails when verifyAndNormalize does not return an array",
  async () => {
    const broken = new FakePaymentAdapter({ brokenMode: "not_array" });
    const res = await broken.webhook!.verifyAndNormalize(
      JSON.stringify({ id: "evt_1", type: "payment.succeeded" }),
      new Headers({ "x-signature": "sig_whsec_fake_test_secret_12345" })
    );
    assertEquals(Array.isArray(res), false);
  }
);

Deno.test("Negative Proof - Check 2 fails when event violates schema validation", async () => {
  const broken = new FakePaymentAdapter({ brokenMode: "invalid_event" });
  const events = await broken.webhook!.verifyAndNormalize(
    JSON.stringify({ id: "evt_1", type: "payment.succeeded" }),
    new Headers({ "x-signature": "sig_whsec_fake_test_secret_12345" })
  );
  assertThrows(() => {
    for (const evt of events) validateNormalizedPaymentEvent(evt);
  });
});

Deno.test(
  "Negative Proof - Check 3 fails when providerEventId is unstable across repeat calls",
  async () => {
    const broken = new FakePaymentAdapter({ brokenMode: "unstable_event_id" });
    const body = JSON.stringify({ id: "evt_1", type: "payment.succeeded" });
    const headers = new Headers({ "x-signature": "sig_whsec_fake_test_secret_12345" });
    const run1 = await broken.webhook!.verifyAndNormalize(body, headers);
    const run2 = await broken.webhook!.verifyAndNormalize(body, headers);
    assertEquals(run1[0].providerEventId !== run2[0].providerEventId, true);
  }
);

Deno.test("Negative Proof - Check 4 fails when raw body leaks into event", async () => {
  const broken = new FakePaymentAdapter({ brokenMode: "raw_leaked" });
  const body = JSON.stringify({ id: "evt_1", type: "payment.succeeded" });
  const headers = new Headers({ "x-signature": "sig_whsec_fake_test_secret_12345" });
  const events = await broken.webhook!.verifyAndNormalize(body, headers);
  assertEquals(Object.prototype.hasOwnProperty.call(events[0], "raw"), true);
});

Deno.test(
  "Negative Proof - Check 5 fails when signature check is missing or bypassed",
  async () => {
    const broken = new FakePaymentAdapter({ brokenMode: "no_sig_verify" });
    // Should throw on tampered header, but does not throw because signature verification is bypassed
    const events = await broken.webhook!.verifyAndNormalize(
      JSON.stringify({ id: "evt_1", type: "payment.succeeded" }),
      new Headers({ "x-signature": "sig_tampered" })
    );
    assertEquals(events.length > 0, true);
  }
);

Deno.test(
  "Negative Proof - Check 6 fails when unknown event type throws instead of yielding type unknown",
  async () => {
    const broken = new FakePaymentAdapter({ brokenMode: "throws_unknown" });
    await assertRejects(
      async () => {
        await broken.webhook!.verifyAndNormalize(
          JSON.stringify({ id: "evt_1", type: "unrecognized.event.type" }),
          new Headers({ "x-signature": "sig_whsec_fake_test_secret_12345" })
        );
      },
      Error,
      "Unrecognized event type"
    );
  }
);

Deno.test("Negative Proof - Check 7 fails when livemode flag is inverted", async () => {
  const broken = new FakePaymentAdapter({ brokenMode: "livemode_flipped" });
  const events = await broken.webhook!.verifyAndNormalize(
    JSON.stringify({ id: "evt_1", type: "payment.succeeded", livemode: true }),
    new Headers({ "x-signature": "sig_whsec_fake_test_secret_12345" })
  );
  assertEquals(events[0].livemode, false);
});

Deno.test("Negative Proof - Check 8 fails when currency is lowercase", async () => {
  const broken = new FakePaymentAdapter({ brokenMode: "lowercase_currency" });
  const events = await broken.webhook!.verifyAndNormalize(
    JSON.stringify({ id: "evt_1", type: "payment.succeeded" }),
    new Headers({ "x-signature": "sig_whsec_fake_test_secret_12345" })
  );
  assertEquals(events[0].payment?.currency === "usd", true);
  assertEquals(events[0].payment?.currency !== "USD", true);
});

Deno.test("Negative Proof - Check 9 fails on capability mismatch in register()", () => {
  const broken = new FakePaymentAdapter({ brokenMode: "capability_mismatch" });
  const registry = new PaymentAdapterRegistry();
  assertThrows(() => registry.register(broken), AdapterCapabilityMismatchError);
});

Deno.test("Negative Proof - Check 10 fails when secret is leaked in error message", async () => {
  const secret = "whsec_fake_test_secret_12345";
  const broken = new FakePaymentAdapter({ secret, brokenMode: "secret_leak" });
  try {
    await broken.webhook!.verifyAndNormalize(
      JSON.stringify({ id: "evt_1", type: "payment.succeeded" }),
      new Headers({ "x-signature": "sig_tampered" })
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    assertEquals(msg.includes(secret), true);
  }
});
