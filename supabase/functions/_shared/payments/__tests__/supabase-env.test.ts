import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  authorizeServiceRequest,
  parsePaymentLivemode,
  resolveSupabaseEnv,
} from "../supabase-env.ts";

Deno.test(
  "resolveSupabaseEnv prefers SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY over legacy keys",
  () => {
    const env: Record<string, string> = {
      SUPABASE_URL: "  https://new-project.supabase.co \n",
      SUPABASE_SECRET_KEY: "  sb_secret_new_key_123 \n",
      SUPABASE_SERVICE_ROLE_KEY: " legacy_service_role_jwt ",
      SUPABASE_PUBLISHABLE_KEY: "  sb_publishable_new_key_456 ",
      SUPABASE_ANON_KEY: " legacy_anon_jwt ",
    };

    const resolved = resolveSupabaseEnv((k) => env[k]);
    assertEquals(resolved.url, "https://new-project.supabase.co");
    assertEquals(resolved.serviceKey, "sb_secret_new_key_123");
    assertEquals(resolved.publishableKey, "sb_publishable_new_key_456");
    assertEquals(resolved.secretKey, "sb_secret_new_key_123");
    assertEquals(resolved.serviceRoleKey, "legacy_service_role_jwt");
    assertEquals(resolved.authorizedServiceKeys, [
      "sb_secret_new_key_123",
      "legacy_service_role_jwt",
    ]);
  }
);

Deno.test(
  "resolveSupabaseEnv falls back to legacy SUPABASE_SERVICE_ROLE_KEY and SUPABASE_ANON_KEY when new keys are absent or blank",
  () => {
    const env: Record<string, string> = {
      SUPABASE_URL: "https://local.supabase.co",
      SUPABASE_SECRET_KEY: "   ",
      SUPABASE_SERVICE_ROLE_KEY: "legacy_service_role_jwt",
      SUPABASE_PUBLISHABLE_KEY: "",
      SUPABASE_ANON_KEY: "legacy_anon_jwt",
    };

    const resolved = resolveSupabaseEnv((k) => env[k]);
    assertEquals(resolved.url, "https://local.supabase.co");
    assertEquals(resolved.serviceKey, "legacy_service_role_jwt");
    assertEquals(resolved.publishableKey, "legacy_anon_jwt");
    assertEquals(resolved.secretKey, undefined);
    assertEquals(resolved.serviceRoleKey, "legacy_service_role_jwt");
    assertEquals(resolved.authorizedServiceKeys, ["legacy_service_role_jwt"]);
  }
);

Deno.test(
  "resolveSupabaseEnv deduplicates identical secret and service_role keys and handles missing env",
  () => {
    const same = resolveSupabaseEnv((k) =>
      k === "SUPABASE_SECRET_KEY" || k === "SUPABASE_SERVICE_ROLE_KEY"
        ? "sb_secret_same_key"
        : undefined
    );
    assertEquals(same.authorizedServiceKeys, ["sb_secret_same_key"]);

    const empty = resolveSupabaseEnv(() => undefined);
    assertEquals(empty.url, "");
    assertEquals(empty.serviceKey, "");
    assertEquals(empty.publishableKey, "");
    assertEquals(empty.authorizedServiceKeys, []);
  }
);

Deno.test(
  "authorizeServiceRequest (R8): accepts sb_secret_* via apikey header without Authorization",
  async () => {
    const secretKey = "sb_secret_cron_r8_key_0123456789";
    const req = new Request("https://edge.test/payment-reconcile", {
      method: "POST",
      headers: { apikey: secretKey },
    });

    const ok = await authorizeServiceRequest(req, {
      bearerSecrets: ["reconcile-secret-xyz", secretKey],
      apiKeys: [secretKey],
    });
    assertEquals(ok, true);
  }
);

Deno.test(
  "authorizeServiceRequest (R8): accepts legacy Bearer reconcile secret even when publishable apikey header is present",
  async () => {
    const reconcileSecret = "reconcile-secret-xyz";
    const secretKey = "sb_secret_cron_r8_key_0123456789";
    const req = new Request("https://edge.test/payment-reconcile", {
      method: "POST",
      headers: {
        apikey: "sb_publishable_public_key",
        Authorization: `Bearer ${reconcileSecret}`,
      },
    });

    const ok = await authorizeServiceRequest(req, {
      bearerSecrets: [reconcileSecret, secretKey],
      apiKeys: [secretKey],
    });
    assertEquals(ok, true);
  }
);

Deno.test(
  "authorizeServiceRequest (R8): supports dual-key rotation across sb_secret_* and legacy service_role",
  async () => {
    const secretKey = "sb_secret_new_012345";
    const legacyServiceKey = "eyJhbGciOiJIUzI1NiJ9.legacy.sig";

    const viaNewApiKey = await authorizeServiceRequest(
      new Request("https://edge.test/payment-reconcile", {
        method: "POST",
        headers: { apikey: secretKey },
      }),
      { bearerSecrets: [secretKey, legacyServiceKey], apiKeys: [secretKey, legacyServiceKey] }
    );
    assertEquals(viaNewApiKey, true);

    const viaLegacyBearer = await authorizeServiceRequest(
      new Request("https://edge.test/payment-reconcile", {
        method: "POST",
        headers: { Authorization: `Bearer ${legacyServiceKey}` },
      }),
      { bearerSecrets: [secretKey, legacyServiceKey], apiKeys: [secretKey, legacyServiceKey] }
    );
    assertEquals(viaLegacyBearer, true);
  }
);

Deno.test(
  "authorizeServiceRequest (R8 negative): rejects publishable/anon apikey, wrong secret, missing headers, or unconfigured secrets",
  async () => {
    const secretKey = "sb_secret_real_012345";
    const reconcileSecret = "reconcile-secret-xyz";
    const opts = {
      bearerSecrets: [reconcileSecret, secretKey],
      apiKeys: [secretKey],
    };

    // Publishable key alone must never authorize
    assertEquals(
      await authorizeServiceRequest(
        new Request("https://edge.test/payment-reconcile", {
          method: "POST",
          headers: { apikey: "sb_publishable_public_key" },
        }),
        opts
      ),
      false
    );

    // Reconcile bearer secret sent on apikey header (not an API key) is rejected
    assertEquals(
      await authorizeServiceRequest(
        new Request("https://edge.test/payment-reconcile", {
          method: "POST",
          headers: { apikey: reconcileSecret },
        }),
        opts
      ),
      false
    );

    // Wrong Bearer and missing headers rejected
    assertEquals(
      await authorizeServiceRequest(
        new Request("https://edge.test/payment-reconcile", {
          method: "POST",
          headers: { Authorization: "Bearer wrong" },
        }),
        opts
      ),
      false
    );
    assertEquals(
      await authorizeServiceRequest(
        new Request("https://edge.test/payment-reconcile", { method: "POST" }),
        opts
      ),
      false
    );

    // Empty/unconfigured server secrets fail closed
    assertEquals(
      await authorizeServiceRequest(
        new Request("https://edge.test/payment-reconcile", {
          method: "POST",
          headers: { apikey: "anything", Authorization: "Bearer anything" },
        }),
        { bearerSecrets: ["", undefined], apiKeys: ["", undefined] }
      ),
      false
    );
  }
);

Deno.test('parsePaymentLivemode accepts only trimmed case-insensitive "true" and "false"', () => {
  assertEquals(parsePaymentLivemode("true"), true);
  assertEquals(parsePaymentLivemode(" TRUE "), true);
  assertEquals(parsePaymentLivemode("\tTrUe\n"), true);

  assertEquals(parsePaymentLivemode("false"), false);
  assertEquals(parsePaymentLivemode(" False "), false);
  assertEquals(parsePaymentLivemode("\nFALSE\t"), false);
});

Deno.test(
  "parsePaymentLivemode throws an explicit error for any invalid or missing value (no silent sandbox fallback)",
  () => {
    const invalidInputs: Array<string | undefined | null> = [
      "live",
      "LIVE",
      "sandbox",
      "production",
      "1",
      "0",
      "yes",
      "no",
      "truee",
      "",
      "   ",
      undefined,
      null,
    ];

    for (const value of invalidInputs) {
      assertThrows(
        () => parsePaymentLivemode(value),
        Error,
        'Invalid PAYMENT_LIVEMODE: expected strictly "true" or "false"'
      );
    }
  }
);
