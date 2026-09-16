# Cloudflare setup — click-by-click (no technical knowledge needed)

You will do two things: create a small program ("Worker"), then tell Cloudflare
which web addresses should go through it. Both are done in the Cloudflare
website. Takes about 10 minutes.

Before you start: `eatae.xyz` must already be added to your own Cloudflare
account and showing as **Active**.

---

## Part 0 — DNS pointing (required for the Worker to run at all)

> **Why this matters:** this site is hosted on Lovable, which is itself behind
> Cloudflare. When the domain pointed at Lovable's IP address directly
> (an "A" record), Cloudflare skipped our Worker routes entirely — the Worker
> was deployed correctly but never received a single request. The only setup
> where the Worker actually fires is Lovable's documented "proxy" mode: both
> addresses must be **proxied CNAME records pointing to the project's
> lovable.app address**. This was applied on 16 Sep 2026 and verified working.

Current correct DNS configuration for the `eatae.xyz` zone:

| Type  | Name | Content                  | Proxy status |
| ----- | ---- | ------------------------ | ------------ |
| CNAME | @    | ibuildeatae.lovable.app  | Proxied      |
| CNAME | www  | ibuildeatae.lovable.app  | Proxied      |

If someone ever changes these back to the A record (`185.158.133.1`), the
social previews will silently stop working again — the site will keep working,
so nothing will look broken. Also enable **Settings → Domains → "Uses
Cloudflare or similar proxy"** for the domain in the Lovable dashboard so
Lovable's side expects this setup.

The Worker Routes themselves stay exactly as described in Part 3.

---

## Part 1 — Create the Worker

1. Go to **https://dash.cloudflare.com** and sign in.
2. In the left-hand menu, click **Compute (Workers)** (on some accounts it is
   called **Workers & Pages**).
3. Click the blue **Create** button (top right).
4. Choose **Start with Hello World!** (a "Worker", not a "Page"), then click
   **Get started**.
5. In the **Name** box, delete what is there and type exactly:

   ```
   eatae-social-preview
   ```

6. Click **Deploy**. Wait for the green success message.
   (Ignore the sample code for now — you replace it in Part 2.)

---

## Part 2 — Paste in the real code

1. You should now be on the Worker's page. If not: **Compute (Workers)** →
   click **eatae-social-preview**.
2. Click **Edit code** (top right; on some accounts the button is labelled
   **Quick edit**).
3. A code editor opens with sample code in the middle panel. Click anywhere in
   that code, then press **Ctrl + A** (Windows) or **Cmd + A** (Mac) to select
   all of it, and press **Delete**. The panel must be completely empty.
4. Open the file `dist/worker.bundled.js` from the project (I will send you its
   full contents as one block). Copy **everything** in it.
5. Click into the now-empty editor panel and paste (**Ctrl + V** / **Cmd + V**).
6. Click **Deploy** (top right of the editor), then confirm **Save and deploy**
   if it asks.
7. Click **Back** / close the editor.

Nothing else to configure — the web addresses and keys are already built into
the code you pasted.

---

## Part 3 — Attach the Route (without this, the Worker does nothing)

1. On the **eatae-social-preview** Worker page, click the **Settings** tab.
2. Click **Domains & Routes** (older accounts: the **Triggers** tab → section
   **Routes**).
3. Click **+ Add** → choose **Route**.
4. Fill in:
   - **Zone**: select `eatae.xyz` from the dropdown.
   - **Route**: type exactly

     ```
     eatae.xyz/menu/*
     ```

   - **Failure mode**: leave as **Fail open** (if it is offered). This means
     that if the Worker ever errors, visitors still get the normal website.
5. Click **Add route**.
6. Repeat steps 3–5 once more for the `www` version, so shared links work either
   way:

   ```
   www.eatae.xyz/menu/*
   ```

You should now see both routes listed under **Domains & Routes**.

---

## Part 4 — Quick self-check

1. Open a normal browser tab and visit any shared menu link, e.g.
   `https://eatae.xyz/menu/…`. It must load the normal site exactly as before.
   If it does not, go to **Settings → Domains & Routes**, delete the routes, and
   tell me — the site is never at risk for more than a moment.
2. Paste the same link into a WhatsApp chat (do not send it) — a picture and
   title preview should appear within a few seconds.

Then tell me it is done and I will run the formal checks (Facebook and X
preview debuggers plus direct request tests).

---

## If something looks different

Cloudflare renames these screens occasionally. The three things you are looking
for, whatever they are called:

- a place to **create a Worker** and name it,
- a place to **edit its code** and **Deploy**,
- a place to add a **Route** of `eatae.xyz/menu/*` on the `eatae.xyz` zone.

---

## For whoever maintains the code later

Do not edit the pasted code in the dashboard — it is generated. Change the files
in `worker/social-preview/src/`, then run:

```bash
cd worker/social-preview
bun run check   # rebuilds dist/worker.bundled.js and runs the smoke tests
```

and paste the new `dist/worker.bundled.js` again (or run `bunx wrangler deploy`,
which does not need the dashboard at all).

---

## Re-deploying an updated version (do this now)

The Worker already exists in your account, so this is shorter than the first
time. About 5 minutes.

1. Go to **https://dash.cloudflare.com** and sign in.
2. Left menu → **Compute (Workers)** → click **eatae-social-preview**.
3. Click **Edit code** (or **Quick edit**).
4. Click anywhere in the code, press **Ctrl + A** (Windows) or **Cmd + A**
   (Mac), then **Delete**. The panel must be completely empty.
5. Paste the new code I sent you (the full contents of
   `dist/worker.bundled.js`) into the empty panel.
6. Click **Deploy**, confirm **Save and deploy** if asked, then close the editor.
7. Click the **Settings** tab → **Domains & Routes** → **+ Add** → **Route**.
   - **Zone**: `eatae.xyz`
   - **Route**: `eatae.xyz/menu/*`
   - **Failure mode**: leave **Fail open**
   Click **Add route**.
8. Repeat step 7 once more with the route `www.eatae.xyz/menu/*`.
9. Self-check: open `https://eatae.xyz/menu` in a browser — the menu library
   must load normally. Open a menu from it — the menu must open normally.
   Then paste that menu's link into a WhatsApp chat (do not send) — a title and
   picture preview should appear within a few seconds.

Tell me when steps 1–8 are done and I will run the formal checks.
