# Social-preview worker (eatae.xyz)

A single Cloudflare Worker that gives link-preview bots real `og:*` tags for any
route registered in `src/registry.ts`. Humans are never affected — they are handed
straight back to the SPA.

## Why a worker and not a backend function

Supabase's functions gateway rewrites HTML responses on `*.supabase.co` to
`text/plain` and adds `X-Content-Type-Options: nosniff`, so preview bots never
parse the markup. `eatae.xyz` serves real `text/html` and preserves custom
headers, so the preview must be produced on this domain.

## Request flow

```text
request -> is it a bot UA (src/crawlers.ts allowlist)?
             no  -> fetch origin SPA unchanged
             yes -> does the path match a registry pattern?
                      no  -> fetch origin SPA unchanged
                      yes -> fetch data -> template -> minimal HTML
                             Content-Type: text/html; charset=utf-8
                             robots: noindex, nofollow
```

## Adding a shareable route

Edit `src/registry.ts` only — append a `PreviewRoute`:

```ts
{
  pattern: "/recipe/:slug",
  validate: { slug: (v) => /^[a-z0-9-]+$/.test(v) },
  fetch: (params, env) => loadRecipe(params.slug, env),
  template: (recipe, { env }) => ({
    title: `${recipe.name} | Eatae`,
    description: recipe.summary,
    image: `${env.SITE_URL}/og-image.jpg`,
    url: `${env.SITE_URL}/recipe/${recipe.slug}`,
  }),
}
```

Then add the matching path to `routes` in `wrangler.toml`.

Fetchers must use **public** endpoints only — never a service-role key; worker
vars ship to the edge.

## Prerequisites (one-time, needs your own Cloudflare zone)

The domain currently uses Hostinger's parked nameservers and sits behind
Lovable's Cloudflare account, which cannot host your workers.

1. Create a free Cloudflare account and add `eatae.xyz` as a zone.
2. Point the registrar's nameservers at the pair Cloudflare gives you.
3. Keep the existing records: `A @ 185.158.133.1` and `CNAME www -> eatae.xyz`,
   both **proxied** (orange cloud).
4. In Lovable: Project Settings → Domains → reconnect `eatae.xyz` with the
   Advanced option "Domain uses Cloudflare or a similar proxy" checked.

## Deploy

Command line:

```bash
cd worker/social-preview
bun run check      # bundle + smoke tests
bunx wrangler deploy
```

Dashboard (non-technical owner): follow `DEPLOY-DASHBOARD.md` and paste
`dist/worker.bundled.js` into Cloudflare's code editor. Rebuild that file with
`bun run bundle` after any source change — never edit it by hand.

## Verify

```bash
curl -sS -A "facebookexternalhit/1.1" https://eatae.xyz/menu/<id> -D- | head -40
curl -sS -A "Twitterbot/1.0"          https://eatae.xyz/menu/<id> | grep 'og:title'
curl -sS -A "Mozilla/5.0"             https://eatae.xyz/menu/<id> -o /dev/null -w '%{http_code}\n'
```

Expect `content-type: text/html; charset=utf-8` and `x-social-preview: eatae-worker`
on the bot responses, and the untouched SPA for the browser UA. Then run the menu
URL through the Facebook Sharing Debugger and X Card Validator.
