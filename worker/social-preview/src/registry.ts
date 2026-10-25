/**
 * Route registry — the ONLY file you edit to make a new route shareable.
 *
 * ## Modification Guide
 * - **New shareable resource**: append one `PreviewRoute` entry below. Give it a
 *   pattern with `:params`, a `fetch` that returns plain data (or `null` when the
 *   resource is gone), and a `template` that maps that data to OG fields.
 *   No new worker, no new function, no changes to `index.ts`.
 * - **Data source**: fetchers call public backend endpoints only. Never put a
 *   service-role key in a worker — it ships to the edge.
 * - **Graceful degradation**: return `null` from `fetch` and the worker passes
 *   the request through to the app unchanged — never an empty or broken preview.
 */

import type { OgPayload } from "./html";

export interface Env {
  /** Base URL of the backend functions host, no trailing slash. */
  SUPABASE_FUNCTIONS_URL: string;
  /** Publishable anon key — safe to ship, used only as the gateway apikey. */
  SUPABASE_ANON_KEY: string;
  /** Public origin of the app, e.g. https://eatae.xyz */
  SITE_URL: string;
}

export interface PreviewRoute<TData = unknown> {
  /** Path pattern with `:name` placeholders, e.g. "/menu/:id". */
  pattern: string;
  /** Optional per-param validators; a failed check means "no match". */
  validate?: Record<string, (value: string) => boolean>;
  fetch: (params: Record<string, string>, env: Env) => Promise<TData | null>;
  template: (data: TData, ctx: { params: Record<string, string>; env: Env }) => OgPayload;
  /** Title/description used when `fetch` returns null. */
  fallback?: (ctx: { params: Record<string, string>; env: Env }) => OgPayload;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const defaultImage = (env: Env) => `${env.SITE_URL}/og-image.jpg`;

/* ------------------------------------------------------------------ */
/* Entry 1 — shared menus                                              */
/* ------------------------------------------------------------------ */

interface SharedMenuRow {
  carte_blanche_phrase?: string | null;
  location?: string | null;
  dining_date?: string | null;
  menu_data?: { dishes?: Array<{ name?: string }> } | null;
}

const sharedMenuRoute: PreviewRoute<SharedMenuRow> = {
  pattern: "/menu/:id",
  validate: { id: (v) => UUID_RE.test(v) },
  async fetch(params, env) {
    const res = await fetch(`${env.SUPABASE_FUNCTIONS_URL}/shared-menu`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({ menuId: params.id }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { menu?: SharedMenuRow };
    return body.menu ?? null;
  },
  template(row, { params, env }) {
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

    return {
      title: `${phrase} | Eatae`,
      description,
      image: defaultImage(env),
      url: `${env.SITE_URL}/menu/${params.id}`,
      type: "article",
    };
  },
  fallback({ params, env }) {
    return {
      title: "Menu Not Found | Eatae",
      description: "This menu may have been deleted or the link is invalid.",
      image: defaultImage(env),
      url: `${env.SITE_URL}/menu/${params.id}`,
    };
  },
};

/** Register additional shareable resource types here. */
export const PREVIEW_ROUTES: PreviewRoute<never>[] = [
  sharedMenuRoute as unknown as PreviewRoute<never>,
];

/* ------------------------------------------------------------------ */
/* Pattern matching                                                    */
/* ------------------------------------------------------------------ */

export function matchRoute(
  pathname: string
): { route: PreviewRoute<never>; params: Record<string, string> } | null {
  const segments = pathname.replace(/\/+$/, "").split("/").filter(Boolean);

  for (const route of PREVIEW_ROUTES) {
    const patternSegments = route.pattern.split("/").filter(Boolean);
    if (patternSegments.length !== segments.length) continue;

    const params: Record<string, string> = {};
    let matched = true;

    for (let i = 0; i < patternSegments.length; i++) {
      const part = patternSegments[i];
      if (part.startsWith(":")) {
        params[part.slice(1)] = decodeURIComponent(segments[i]);
      } else if (part !== segments[i]) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    const validators = route.validate ?? {};
    const valid = Object.entries(validators).every(([key, check]) => check(params[key] ?? ""));
    if (!valid) continue;

    return { route, params };
  }

  return null;
}
