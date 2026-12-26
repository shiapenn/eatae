import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  buildCorsHeaders,
  isAllowedOrigin,
  parseExtraAllowedOrigins,
  resolveOrigin,
} from "../../_shared/cors.ts";

Deno.test("cors: allows production domains and localhost origins only by default", () => {
  for (const allowed of [
    "https://eatae.xyz",
    "https://www.eatae.xyz",
    "http://localhost",
    "http://localhost:8080",
    "http://127.0.0.1:5173",
  ]) {
    assertEquals(isAllowedOrigin(allowed, []), true, `Expected allowed: ${allowed}`);
  }
});

Deno.test("cors (R13): refuses all Lovable origins and unrelated/look-alike hosts", () => {
  for (const refused of [
    "https://ibuildeatae.lovable.app",
    "https://anything.lovable.app",
    "https://id-preview--4c6bf681-94bf-4916-bd15-f78823fee882.lovable.app",
    "https://4c6bf681-94bf-4916-bd15-f78823fee882.lovableproject.com",
    "https://4c6bf681-94bf-4916-bd15-f78823fee882-dev.lovableproject.com",
    "https://evil.example.com",
    "https://eatae.xyz.evil.com",
    "http://eatae.xyz",
    "",
  ]) {
    assertEquals(isAllowedOrigin(refused, []), false, `Expected refused: ${refused}`);
  }
});

Deno.test(
  "cors: parseExtraAllowedOrigins accepts exact https origins only and ignores invalid entries",
  () => {
    const parsed = parseExtraAllowedOrigins(
      [
        "https://staging.eatae.xyz",
        "https://eatae-preview.pages.dev",
        "https://*.pages.dev",
        "http://staging.eatae.xyz",
        "https://staging.eatae.xyz/path",
        "https://user:pass@staging.eatae.xyz",
        "not-a-url",
        "",
      ].join(", ")
    );

    assertEquals(parsed, ["https://staging.eatae.xyz", "https://eatae-preview.pages.dev"]);
    assertEquals(isAllowedOrigin("https://staging.eatae.xyz", parsed), true);
    assertEquals(isAllowedOrigin("https://other.pages.dev", parsed), false);
  }
);

Deno.test(
  "cors: resolveOrigin and buildCorsHeaders fall back to primary domain on refused origin",
  () => {
    const refusedReq = new Request("https://example.test/functions/v1/generate-menu", {
      headers: { Origin: "https://attacker.lovable.app" },
    });
    assertEquals(resolveOrigin(refusedReq, []), "https://eatae.xyz");

    const allowedReq = new Request("https://example.test/functions/v1/generate-menu", {
      headers: { Origin: "https://www.eatae.xyz" },
    });
    const headers = buildCorsHeaders(allowedReq);
    assertEquals(headers["Access-Control-Allow-Origin"], "https://www.eatae.xyz");
    assertEquals(headers["Vary"], "Origin");
  }
);
