/**
 * Smoke test for the single-file standalone social-preview bundle.
 * Run: bun run test  (from worker/social-preview)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import worker from "../dist/worker.bundled.js";

const MENU_ID = "37ed7f40-a7f2-4429-a786-a288e35eccfd";
const UNSHARED_ID = "8640e7e8-bdda-4941-a8d2-2776051b3a2d";
const ERROR_ID = "11111111-2222-4333-8444-555555555555";
const TEST_ENV = {
  SITE_URL: "https://eatae.xyz",
  SUPABASE_FUNCTIONS_URL: "https://staging-example.supabase.co/functions/v1",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key_only",
};

const realFetch = globalThis.fetch;
let passthroughHits = 0;
let lastPassthroughUrl = null;
let lastGatewayHeaders = null;

globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.includes("/shared-menu")) {
    lastGatewayHeaders = new Headers(init?.headers);
    const rawBody = init?.body ?? (typeof input === "string" ? undefined : input.body);
    const body = JSON.parse(rawBody ?? "{}");
    if (body.menuId === ERROR_ID) {
      throw new Error("Simulated upstream network failure");
    }
    if (body.menuId === UNSHARED_ID) {
      return new Response(JSON.stringify({ error: "shared_menu_not_found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        menu: {
          carte_blanche_phrase: "A Quiet Autumn Table",
          location: "Kuala Lumpur",
          dining_date: "2026-09-16",
          menu_data: { dishes: [{ name: "Chilled Melon" }, { name: "Clay Pot Rice" }] },
        },
      }),
      { headers: { "Content-Type": "application/json" } }
    );
  }
  passthroughHits += 1;
  lastPassthroughUrl = url;
  return new Response("<html>SPA shell</html>", {
    headers: {
      "Content-Type": "text/html",
      Vary: "Accept-Encoding",
    },
  });
};

const results = [];
function check(name, cond, extra = "") {
  results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!cond) process.exitCode = 1;
}

const get = (path, ua, env = TEST_ENV) =>
  worker.fetch(new Request(`https://eatae.xyz${path}`, { headers: { "User-Agent": ua } }), env);

// 0. bundle contains no hardcoded old Lovable project ref or baked anon JWT
{
  const bundleSource = readFileSync(resolve(import.meta.dirname, "../dist/worker.bundled.js"), "utf8");
  check("bundle has no old project ref", !bundleSource.includes("yityvtolpcpbmxqnddan"));
  check("bundle has no baked JWT", !bundleSource.includes("eyJhbGci"));
}

// 1. bot on a registered route -> preview HTML + security headers + publishable apikey only (R8)
let res = await get(`/menu/${MENU_ID}`, "facebookexternalhit/1.1");
let body = await res.text();
check("bot gets text/html", res.headers.get("content-type") === "text/html; charset=utf-8");
check("bot gets worker marker", res.headers.get("x-social-preview") === "eatae-worker");
check("og:title from menu data", body.includes('content="A Quiet Autumn Table | Eatae"'));
check("og:description has dishes", body.includes("Clay Pot Rice"));
check("noindex present", body.includes('content="noindex, nofollow"'));
check("HSTS on preview", res.headers.get("strict-transport-security") === "max-age=31536000; includeSubDomains");
check("nosniff on preview", res.headers.get("x-content-type-options") === "nosniff");
check("Referrer-Policy on preview", res.headers.get("referrer-policy") === "strict-origin-when-cross-origin");
check(
  "strict CSP on preview",
  res.headers.get("content-security-policy") === "default-src 'none'; frame-ancestors 'none'",
  res.headers.get("content-security-policy") ?? "missing"
);
check(
  "Vary: User-Agent on preview",
  res.headers.get("vary") === "User-Agent",
  res.headers.get("vary") ?? "missing"
);
check("publishable key sent on apikey", lastGatewayHeaders?.get("apikey") === TEST_ENV.SUPABASE_PUBLISHABLE_KEY);
check("publishable key NOT sent as Bearer JWT (R8)", lastGatewayHeaders?.get("authorization") === null);

// 1b. legacy JWT key still sends both apikey and Authorization: Bearer (including when SUPABASE_PUBLISHABLE_KEY is whitespace-only)
{
  const legacyJwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature_placeholder";
  const r = await get(`/menu/${MENU_ID}`, "Twitterbot/1.0", {
    ...TEST_ENV,
    SUPABASE_PUBLISHABLE_KEY: "   ",
    SUPABASE_ANON_KEY: legacyJwt,
  });
  check("whitespace publishable key falls back to legacy JWT", r.headers.get("x-social-preview") === "eatae-worker");
  check("legacy JWT sent on apikey", lastGatewayHeaders?.get("apikey") === legacyJwt);
  check("legacy JWT sent as Bearer", lastGatewayHeaders?.get("authorization") === `Bearer ${legacyJwt}`);
}

// 1c. missing env degrades gracefully to SPA passthrough (never crashes or calls old project)
{
  const before = passthroughHits;
  const r = await get(`/menu/${MENU_ID}`, "facebookexternalhit/1.1", {});
  check(
    "missing env gracefully passes through to SPA",
    passthroughHits === before + 1 && r.status === 200 && !r.headers.get("x-social-preview")
  );
}

// 2. other bot UAs
for (const ua of ["Twitterbot/1.0", "WhatsApp/2.23", "Slackbot-LinkExpanding 1.0"]) {
  const r = await get(`/menu/${MENU_ID}`, ua);
  check(`bot UA handled: ${ua}`, r.headers.get("x-social-preview") === "eatae-worker");
}

// 3. normal browser -> passthrough to SPA with merged Vary: User-Agent
const before = passthroughHits;
res = await get(
  `/menu/${MENU_ID}`,
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128 Safari/537.36"
);
check(
  "browser passthrough",
  passthroughHits === before + 1 && !res.headers.get("x-social-preview")
);
check(
  "browser passthrough on /menu/:id merges Vary: User-Agent without overwriting Accept-Encoding",
  res.headers.get("vary") === "Accept-Encoding, User-Agent",
  res.headers.get("vary") ?? "missing"
);

// 4. bot on an unregistered route -> passthrough without adding User-Agent to Vary
const before2 = passthroughHits;
const unregisteredRes = await get("/pricing", "Twitterbot/1.0");
check("unregistered route passthrough", passthroughHits === before2 + 1);
check(
  "unregistered route keeps origin Vary untouched",
  unregisteredRes.headers.get("vary") === "Accept-Encoding",
  unregisteredRes.headers.get("vary") ?? "missing"
);

// 5. bot with a malformed id or malformed percent-encoding -> passthrough (never throws URIError)
const before3 = passthroughHits;
await get("/menu/not-a-uuid", "Twitterbot/1.0");
check("invalid id passthrough", passthroughHits === before3 + 1);

{
  const beforeBadUri = passthroughHits;
  const r = await get("/menu/%E0%A4%A", "facebookexternalhit/1.1");
  check(
    "malformed percent-encoding degrades to SPA passthrough (no URIError)",
    passthroughHits === beforeBadUri + 1 && r.status === 200 && !r.headers.get("x-social-preview")
  );
}

// 6. bare /menu (library page, no id) -> untouched passthrough, both UAs
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128 Safari/537.36";
for (const [label, ua] of [
  ["browser", BROWSER_UA],
  ["bot", "Twitterbot/1.0"],
]) {
  const beforeHit = passthroughHits;
  const r = await get("/menu", ua);
  check(
    `bare /menu passthrough (${label})`,
    passthroughHits === beforeHit + 1 && r.status === 200 && !r.headers.get("x-social-preview")
  );
  check(
    `bare /menu URL untouched (${label})`,
    lastPassthroughUrl === "https://eatae.xyz/menu",
    lastPassthroughUrl
  );
}

// 7. trailing slash /menu/ -> untouched passthrough
{
  const beforeHit = passthroughHits;
  await get("/menu/", BROWSER_UA);
  check(
    "/menu/ passthrough URL untouched",
    passthroughHits === beforeHit + 1 && lastPassthroughUrl === "https://eatae.xyz/menu/",
    lastPassthroughUrl
  );
}

// 8. no request is ever redirected, and no query param is ever added
{
  const beforeHit = passthroughHits;
  const r = await get(`/menu/${MENU_ID}`, BROWSER_UA);
  check(
    "browser on valid id: no redirect, URL untouched",
    r.status === 200 &&
      passthroughHits === beforeHit + 1 &&
      lastPassthroughUrl === `https://eatae.xyz/menu/${MENU_ID}`,
    lastPassthroughUrl
  );
}
{
  const beforeHit = passthroughHits;
  await get("/menu/not-a-uuid", BROWSER_UA);
  check(
    "invalid id browser: URL untouched",
    passthroughHits === beforeHit + 1 && lastPassthroughUrl === "https://eatae.xyz/menu/not-a-uuid",
    lastPassthroughUrl
  );
}

// 9. bot on a valid-UUID menu whose endpoint 404s (unshared/deleted) -> passthrough
{
  const beforeHit = passthroughHits;
  const r = await get(`/menu/${UNSHARED_ID}`, "facebookexternalhit/1.1");
  const b = await r.text();
  check(
    "unshared menu: bot passthrough, no worker preview, Vary: User-Agent preserved",
    passthroughHits === beforeHit + 1 &&
      r.status === 200 &&
      !r.headers.get("x-social-preview") &&
      r.headers.get("vary") === "Accept-Encoding, User-Agent" &&
      b.includes("SPA shell") &&
      !b.includes("Menu Not Found"),
    lastPassthroughUrl
  );
  check(
    "unshared menu: URL untouched",
    lastPassthroughUrl === `https://eatae.xyz/menu/${UNSHARED_ID}`,
    lastPassthroughUrl
  );
}

// 10. bot on a valid-UUID menu whose backend fetch throws -> catch-block passthrough preserves Vary: User-Agent
{
  const beforeHit = passthroughHits;
  const origConsoleError = console.error;
  console.error = () => {};
  let r;
  try {
    r = await get(`/menu/${ERROR_ID}`, "Twitterbot/1.0");
  } finally {
    console.error = origConsoleError;
  }
  const b = await r.text();
  check(
    "backend fetch throw: catch fallback passes through with Vary: User-Agent",
    passthroughHits === beforeHit + 1 &&
      r.status === 200 &&
      !r.headers.get("x-social-preview") &&
      r.headers.get("vary") === "Accept-Encoding, User-Agent" &&
      b.includes("SPA shell"),
    `vary=${JSON.stringify(r.headers.get("vary"))}`
  );
}

globalThis.fetch = realFetch;
console.log(results.join("\n"));
