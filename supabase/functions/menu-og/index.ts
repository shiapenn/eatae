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
 * - **Logic swap**: shared public overview comes from the service repository.
 * - **Data source**: app_settings sharing.public_base_url is shared with Share and Worker.
 */

import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment } from "../_shared/menu-runtime.ts";
import { PUBLIC_BASE_URL_KEY, publicSiteBase } from "../_shared/public-site.ts";
import { failureReference } from "../_shared/failure.ts";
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
  image: string;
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
    <meta property="og:image" content="${escapeHtml(opts.image)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${escapeHtml(opts.image)}" />

    <meta http-equiv="refresh" content="0; url=${redirect}" />
  </head>
  <body>
    <p><a href="${redirect}">${title}</a></p>
    <script>window.location.replace(${JSON.stringify(opts.redirect)});</script>
  </body>
</html>
`;
}

function htmlResponse(body: string, cors: Record<string, string>, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",

      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "public, max-age=300",
      ...cors,
    },
  });
}

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req, "GET, OPTIONS");
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: cors,
    });
  }

  try {
    const { repository } = serverEnvironment();
    const settings = await repository.settings();
    const SITE_URL = publicSiteBase(
      settings.get(PUBLIC_BASE_URL_KEY)?.value,
      req.headers.get("Origin") || req.url
    );
    const image = `${SITE_URL}/og-image.jpg`;
    const url = new URL(req.url);
    const menuId = url.pathname.split("/").filter(Boolean).pop() ?? "";

    if (!UUID_RE.test(menuId)) {
      return htmlResponse(
        renderHtml({
          image,
          title: "Menu Not Found | Eatae",
          description: "This menu link is invalid or the menu has been deleted.",
          canonical: `${SITE_URL}/`,
          redirect: `${SITE_URL}/`,
        }),
        cors,
        404
      );
    }

    const target = `${SITE_URL}/menu/${menuId}`;

    const record = await repository.record(menuId);
    const rows = record?.is_shared === true && record.status === "saved" ? [record] : [];

    if (!Array.isArray(rows) || rows.length === 0) {
      return htmlResponse(
        renderHtml({
          image,
          title: "Menu Not Found | Eatae",
          description: "This menu may have been deleted or the link is invalid.",
          canonical: target,
          redirect: target,
        }),
        cors,
        404
      );
    }

    const row = rows[0] as {
      carte_blanche_phrase?: string;
      location?: string;
      dining_date?: string;
      menu_data?: { dishes?: Array<{ name?: string }> };
    };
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
        image,
        title: `${phrase} | Eatae`,
        description,
        canonical: target,
        redirect: target,
      }),
      cors
    );
  } catch (err) {
    const reference = failureReference("menu_og_failed", err);
    return new Response(JSON.stringify({ error: "content_unavailable", reference }), {
      status: 503,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
});
