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
import { publicSiteBase } from "../../../supabase/functions/_shared/public-site";

export interface Env {
  /** Base URL of the backend functions host, no trailing slash (e.g. https://<ref>.supabase.co/functions/v1). */
  SUPABASE_FUNCTIONS_URL?: string;
  /** Supabase publishable key (`sb_publishable_*`) — safe to ship, sent on `apikey`. */
  SUPABASE_PUBLISHABLE_KEY?: string;
  /** Legacy anon JWT alias supported during transition. */
  SUPABASE_ANON_KEY?: string;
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
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY_JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

const defaultImage = (env: Env) => `${env.SITE_URL}/og-image.jpg`;

export function isLegacyJwt(key: string): boolean {
  return LEGACY_JWT_RE.test(key);
}

export function resolveFunctionsBaseUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === "https:";
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (!isHttps && !isLocalHttp) return null;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    return trimmed;
  } catch {
    return null;
  }
}

export function resolvePublicApiKey(env: Env): string | null {
  const publishable = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (publishable) return publishable;
  const legacyAnon = env.SUPABASE_ANON_KEY?.trim();
  return legacyAnon || null;
}

/**
 * Builds gateway headers for public Edge Function calls.
 * New Supabase publishable keys (`sb_publishable_*`) are NOT JWTs (R8), so they
 * are sent on `apikey` only; legacy anon JWTs keep `Authorization: Bearer` too.
 */
export function buildGatewayHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: apiKey,
  };
  if (isLegacyJwt(apiKey)) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

/* ------------------------------------------------------------------ */
/* Entry 1 — shared menus                                              */
/* ------------------------------------------------------------------ */

interface SharedMenuRow {
  publicBaseUrl?: string;
  carte_blanche_phrase?: string | null;
  location?: string | null;
  dining_date?: string | null;
  menu_data?: { dishes?: Array<{ name?: string }> } | null;
}

const sharedMenuRoute: PreviewRoute<SharedMenuRow> = {
  pattern: "/menu/:id",
  validate: { id: (v) => UUID_RE.test(v) },
  async fetch(params, env) {
    const functionsUrl = resolveFunctionsBaseUrl(env.SUPABASE_FUNCTIONS_URL);
    const apiKey = resolvePublicApiKey(env);
    if (!functionsUrl || !apiKey) return null;

    const res = await fetch(`${functionsUrl}/shared-menu`, {
      method: "POST",
      headers: buildGatewayHeaders(apiKey),
      body: JSON.stringify({ menuId: params.id }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { menu?: SharedMenuRow; publicBaseUrl?: string };
    return body.menu ? { ...body.menu, publicBaseUrl: body.publicBaseUrl } : null;
  },
  template(row, { params, env }) {
    const siteUrl = publicSiteBase(row.publicBaseUrl, env.SITE_URL);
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
      image: defaultImage({ ...env, SITE_URL: siteUrl }),
      url: `${siteUrl}/menu/${params.id}`,
      type: "article",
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
        try {
          params[part.slice(1)] = decodeURIComponent(segments[i]);
        } catch {
          matched = false;
          break;
        }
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
