# Cloudflare dashboard deploy (standalone social-preview fallback)

> **Note:** When hosting Eatae with the unified root `wrangler.jsonc` (Cloudflare Workers with Static Assets — see `worker/HOSTING-AND-DNS.md`), social previews are already built into the main `eatae-web` Worker and you do **not** need this standalone Worker.
>
> Use this guide only if you choose to host the static SPA on Cloudflare Pages and attach `eatae-social-preview` as a separate Worker on `eatae.xyz/menu/*`.

Before you start: `eatae.xyz` must be **Active** in your own Cloudflare account and DNS records must be proxied (orange cloud). Do **not** change production DNS until WP8 cutover approval.

---

## Part 1 — Create or open the Worker

1. Sign in to **https://dash.cloudflare.com**.
2. Open **Compute (Workers)** → select **eatae-social-preview** (or click **Create** → **Start with Hello World!** and name it `eatae-social-preview`).

---

## Part 2 — Upload the bundled code

1. Rebuild the single-file bundle locally from the repository:

   ```bash
   cd worker/social-preview
   bun run check
   ```

2. Click **Edit code** (or **Quick edit**) on the `eatae-social-preview` Worker.
3. Replace the editor contents with the full contents of `worker/social-preview/dist/worker.bundled.js`.
4. Click **Deploy**.

---

## Part 3 — Configure Worker Variables (required — no keys are baked into code)

1. Open the Worker's **Settings** → **Variables and Secrets**.
2. Add the following **Text** variables for your target Supabase project (staging or production — never the retired old project):
   - `SITE_URL`: `https://eatae.xyz`
   - `SUPABASE_FUNCTIONS_URL`: `https://<your-new-supabase-ref>.supabase.co/functions/v1`
   - `SUPABASE_PUBLISHABLE_KEY`: `<your-new-sb_publishable-key>`
3. Click **Deploy** / **Save**.

---

## Part 4 — Attach Routes (at WP8 cutover only)

1. Open **Settings** → **Domains & Routes** → **+ Add** → **Route**.
2. Add:
   - **Zone**: `eatae.xyz`
   - **Route**: `eatae.xyz/menu/*`
   - **Failure mode**: **Fail open**
3. Repeat for `www.eatae.xyz/menu/*` (if not already redirected at the zone level).

---

## Part 5 — Quick self-check

1. Open `https://eatae.xyz/menu` and a shared `https://eatae.xyz/menu/<id>` in a normal browser — the SPA must load normally.
2. Verify crawler output:

   ```bash
   curl -sS -A "facebookexternalhit/1.1" https://eatae.xyz/menu/<id> -D- | head -40
   ```

   Expect `content-type: text/html; charset=utf-8`, `x-social-preview: eatae-worker`, and `og:title` / `og:description` / `og:image`.
