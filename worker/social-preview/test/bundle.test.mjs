/**
 * Smoke test for the single-file dashboard bundle.
 * Run: bun run test  (from worker/social-preview)
 */
import worker from "../dist/worker.bundled.js";

const MENU_ID = "37ed7f40-a7f2-4429-a786-a288e35eccfd";
const UNSHARED_ID = "8640e7e8-bdda-4941-a8d2-2776051b3a2d";
const realFetch = globalThis.fetch;
let passthroughHits = 0;
let lastPassthroughUrl = null;

globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.includes("/shared-menu")) {
    const rawBody = init?.body ?? (typeof input === "string" ? undefined : input.body);
    const body = JSON.parse(rawBody ?? "{}");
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
    headers: { "Content-Type": "text/html" },
  });
};

const results = [];
function check(name, cond, extra = "") {
  results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!cond) process.exitCode = 1;
}

const get = (path, ua) =>
  worker.fetch(new Request(`https://eatae.xyz${path}`, { headers: { "User-Agent": ua } }), {});

// 1. bot on a registered route -> preview HTML
let res = await get(`/menu/${MENU_ID}`, "facebookexternalhit/1.1");
let body = await res.text();
check("bot gets text/html", res.headers.get("content-type") === "text/html; charset=utf-8");
check("bot gets worker marker", res.headers.get("x-social-preview") === "eatae-worker");
check("og:title from menu data", body.includes('content="A Quiet Autumn Table | Eatae"'));
check("og:description has dishes", body.includes("Clay Pot Rice"));
check("noindex present", body.includes('content="noindex, nofollow"'));

// 2. other bot UAs
for (const ua of ["Twitterbot/1.0", "WhatsApp/2.23", "Slackbot-LinkExpanding 1.0"]) {
  const r = await get(`/menu/${MENU_ID}`, ua);
  check(`bot UA handled: ${ua}`, r.headers.get("x-social-preview") === "eatae-worker");
}

// 3. normal browser -> passthrough to SPA
const before = passthroughHits;
res = await get(
  `/menu/${MENU_ID}`,
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128 Safari/537.36"
);
check(
  "browser passthrough",
  passthroughHits === before + 1 && !res.headers.get("x-social-preview")
);

// 4. bot on an unregistered route -> passthrough
const before2 = passthroughHits;
await get("/pricing", "Twitterbot/1.0");
check("unregistered route passthrough", passthroughHits === before2 + 1);

// 5. bot with a malformed id -> passthrough (validator rejects)
const before3 = passthroughHits;
await get("/menu/not-a-uuid", "Twitterbot/1.0");
check("invalid id passthrough", passthroughHits === before3 + 1);

// 6. bare /menu (library page, no id) -> untouched passthrough, both UAs
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128 Safari/537.36";
for (const [label, ua] of [
  ["browser", BROWSER_UA],
  ["bot", "Twitterbot/1.0"],
]) {
  const before = passthroughHits;
  const r = await get("/menu", ua);
  check(
    `bare /menu passthrough (${label})`,
    passthroughHits === before + 1 && r.status === 200 && !r.headers.get("x-social-preview")
  );
  check(
    `bare /menu URL untouched (${label})`,
    lastPassthroughUrl === "https://eatae.xyz/menu",
    lastPassthroughUrl
  );
}

// 7. trailing slash /menu/ -> untouched passthrough
{
  const before = passthroughHits;
  await get("/menu/", BROWSER_UA);
  check(
    "/menu/ passthrough URL untouched",
    passthroughHits === before + 1 && lastPassthroughUrl === "https://eatae.xyz/menu/",
    lastPassthroughUrl
  );
}

// 8. no request is ever redirected, and no query param is ever added
{
  const before = passthroughHits;
  const r = await get(`/menu/${MENU_ID}`, BROWSER_UA);
  check(
    "browser on valid id: no redirect, URL untouched",
    r.status === 200 &&
      passthroughHits === before + 1 &&
      lastPassthroughUrl === `https://eatae.xyz/menu/${MENU_ID}`,
    lastPassthroughUrl
  );
}
{
  const before = passthroughHits;
  await get("/menu/not-a-uuid", BROWSER_UA);
  check(
    "invalid id browser: URL untouched",
    passthroughHits === before + 1 && lastPassthroughUrl === "https://eatae.xyz/menu/not-a-uuid",
    lastPassthroughUrl
  );
}

// 9. bot on a valid-UUID menu whose endpoint 404s (unshared/deleted) -> passthrough
{
  const before = passthroughHits;
  const r = await get(`/menu/${UNSHARED_ID}`, "facebookexternalhit/1.1");
  const b = await r.text();
  check(
    "unshared menu: bot passthrough, no worker preview",
    passthroughHits === before + 1 &&
      r.status === 200 &&
      !r.headers.get("x-social-preview") &&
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

globalThis.fetch = realFetch;
console.log(results.join("\n"));
