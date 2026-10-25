/**
 * menu-og — crawler-facing HTML shell for shared menus.
 *
 * The app is a client-rendered SPA, so link-preview bots (Facebook, WhatsApp,
 * Slack, LinkedIn, X) never see the per-menu tags React injects. This function
 * returns a tiny static HTML document containing real og:* tags built from the
 * menu row, plus `noindex` for search crawlers, and bounces human visitors to
 * the real app route.
 *
 * ## Modification Guide
 * - **Design tweak**: edit `renderHtml` below — it is deliberately dependency-free.
 * - **Logic swap**: menu data comes from the public `get_shared_menu` RPC (the same
 *   RLS-checked path the app uses); swap the RPC name if the contract changes.
 * - **Data source**: called as `/functions/v1/menu-og/<menuId>`; the share link in
 *   `src/components/ShareMenuPopover.tsx` points here.
 */

const SITE_URL = "https://eatae.xyz";
const DEFAULT_IMAGE = `${SITE_URL}/og-image.jpg`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderHtml(opts: {
  title: string;
  description: string;
  canonical: string;
  redirect: string;
}): string {
  const title = escapeHtml(opts.title);
  const description = escapeHtml(opts.description);
  const url = escapeHtml(opts.canonical);
  const redirect = escapeHtml(opts.redirect);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="noindex, nofollow" />
    <link rel="canonical" href="${url}" />

    <meta property="og:site_name" content="Eatae" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${DEFAULT_IMAGE}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${DEFAULT_IMAGE}" />

    <meta http-equiv="refresh" content="0; url=${redirect}" />
  </head>
  <body>
    <p><a href="${redirect}">${title}</a></p>
    <script>window.location.replace(${JSON.stringify(opts.redirect)});</script>
  </body>
</html>
`;
}

function htmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, apikey, content-type",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
      },
    });
  }

  const url = new URL(req.url);
  const menuId = url.pathname.split("/").filter(Boolean).pop() ?? "";

  if (!UUID_RE.test(menuId)) {
    return htmlResponse(
      renderHtml({
        title: "Menu Not Found | Eatae",
        description: "This menu link is invalid or the menu has been deleted.",
        canonical: `${SITE_URL}/`,
        redirect: `${SITE_URL}/`,
      }),
      404
    );
  }

  const target = `${SITE_URL}/menu/${menuId}`;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) throw new Error("configuration_unavailable");

    // `get_shared_menu_for` is service-role only; it returns saved (public) menus
    // and, with a viewer id, that viewer's own drafts. No viewer is passed here.
    const rpc = await fetch(`${supabaseUrl}/rest/v1/rpc/get_shared_menu_for`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_menu_id: menuId, p_viewer: null }),
    });

    if (!rpc.ok) {
      console.error(`[MENU-OG] read unavailable [${rpc.status}]`);
      throw new Error("rpc_failed");
    }

    const rows = (await rpc.json()) as Array<{
      carte_blanche_phrase?: string | null;
      location?: string | null;
      dining_date?: string | null;
      menu_data?: { dishes?: Array<{ name?: string }> } | null;
    }>;

    if (!Array.isArray(rows) || rows.length === 0) {
      return htmlResponse(
        renderHtml({
          title: "Menu Not Found | Eatae",
          description: "This menu may have been deleted or the link is invalid.",
          canonical: target,
          redirect: target,
        }),
        404
      );
    }

    const row = rows[0];
    const phrase = (row.carte_blanche_phrase || "Shared Menu").trim();
    const dateLabel = row.dining_date
      ? new Date(row.dining_date).toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
        })
      : "";
    const dishes = (row.menu_data?.dishes ?? [])
      .map((d) => d?.name)
      .filter((n): n is string => Boolean(n))
      .slice(0, 4)
      .join(" \u00b7 ");

    const description =
      [[row.location, dateLabel].filter(Boolean).join(" \u2022 "), dishes]
        .filter(Boolean)
        .join(" \u2014 ")
        .slice(0, 280) || "A personalised menu crafted with Eatae.";

    return htmlResponse(
      renderHtml({
        title: `${phrase} | Eatae`,
        description,
        canonical: target,
        redirect: target,
      })
    );
  } catch (err) {
    console.error("[MENU-OG] error:", err);
    return htmlResponse(
      renderHtml({
        title: "Shared Menu | Eatae",
        description: "A personalised menu crafted with Eatae.",
        canonical: target,
        redirect: target,
      })
    );
  }
});
