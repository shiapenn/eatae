# Social-preview worker (`eatae.xyz`)

Shared OpenGraph preview modules used by both:

1. **Primary (unified Cloudflare hosting):** root `wrangler.jsonc` + `worker/hosting/src/index.ts`, which serves the static SPA (`dist/`), SPA fallback, `www` -> apex HTTPS redirects, edge security headers, and `/menu/:id` crawler OG previews in a single Worker deployment. See `worker/HOSTING-AND-DNS.md`.
2. **Standalone fallback (optional):** `worker/social-preview/wrangler.toml`, if static assets are hosted separately on Cloudflare Pages and you want a standalone Worker attached to `eatae.xyz/menu/*`.

## Why a worker and not a backend function

Supabase's functions gateway rewrites HTML responses on `*.supabase.co` to
`text/plain` and adds `X-Content-Type-Options: nosniff`, so preview bots never
parse the markup. `eatae.xyz` serves real `text/html` and preserves custom
headers, so the preview must be produced on the app domain.

## Request flow

```text
request -> is it a bot UA (src/crawlers.ts allowlist)?
             no  -> serve origin SPA unchanged
             yes -> does the path match a registry pattern?
                      no  -> serve origin SPA unchanged
                      yes -> fetch public `shared-menu` overview -> template -> minimal HTML
                             Content-Type: text/html; charset=utf-8
                             X-Robots-Tag: noindex, nofollow
                             + edge security headers
```

## Runtime variables (no secrets hardcoded in repo)

Configure these as Cloudflare Worker Variables per environment (staging / production):

- `SITE_URL` — canonical origin (default `https://eatae.xyz`)
- `SUPABASE_FUNCTIONS_URL` — `https://<project-ref>.supabase.co/functions/v1`
- `SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key (`sb_publishable_*`), sent on the `apikey` header only (never as a Bearer JWT). Legacy `SUPABASE_ANON_KEY` is accepted during transition.

Fetchers call **public** endpoints only — never put a service-role or secret key in a Worker.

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

Both `worker/hosting/` and standalone `worker/social-preview/` pick up the new route automatically.

## Check & deploy (standalone mode)

```bash
cd worker/social-preview
bun run check      # builds dist/worker.bundled.js and runs smoke tests
bunx wrangler deploy -c wrangler.toml --var SUPABASE_FUNCTIONS_URL:https://<ref>.supabase.co/functions/v1 --var SUPABASE_PUBLISHABLE_KEY:<sb_publishable_...>
```

For the Cloudflare dashboard quick-edit flow, see `DEPLOY-DASHBOARD.md`.

## Verify

```bash
curl -sS -A "facebookexternalhit/1.1" https://eatae.xyz/menu/<id> -D- | head -40
curl -sS -A "Twitterbot/1.0"          https://eatae.xyz/menu/<id> | grep 'og:title'
curl -sS -A "Mozilla/5.0"             https://eatae.xyz/menu/<id> -o /dev/null -w '%{http_code}\n'
```

Expect `content-type: text/html; charset=utf-8`, `x-social-preview: eatae-worker`,
and edge security headers on the bot responses, and the untouched SPA for the browser UA.
