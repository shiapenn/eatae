/**
 * Seo — single per-route head-metadata component.
 *
 * ## Modification Guide
 * - **Copy tweak**: edit `src/config/seo.ts`; never inline strings at a call site.
 * - **Logic swap**: this wraps `react-helmet-async`. Because the app is a pure
 *   client-rendered SPA, these tags are visible to JS-executing crawlers only.
 *   Non-JS link-preview bots read the static `index.html` head, or — for shared
 *   menus — the `menu-og` edge function.
 * - **Usage**: `<Seo meta={ROUTE_SEO.pricing} />` or pass explicit overrides for
 *   dynamic pages.
 */
import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { SITE_URL, SITE_NAME, DEFAULT_OG_IMAGE, type SeoMeta } from "@/config/seo";

interface SeoProps {
  meta: SeoMeta;
  /** Overrides `meta.path` for dynamic routes (e.g. /legal/:type). */
  path?: string;
  image?: string;
}

/**
 * Static fallback tags in index.html exist for non-JS crawlers. Once Helmet has
 * injected the per-route equivalents, the static copies would duplicate them, so
 * they are dropped from the live document on first mount (the served HTML file
 * still carries them for bots that never run JS).
 */
const STATIC_FALLBACK_SELECTOR =
  'meta[name="description"]:not([data-rh]), meta[property^="og:"]:not([data-rh]), meta[name^="twitter:"]:not([data-rh])';

function useDropStaticFallbackTags() {
  useEffect(() => {
    document.head.querySelectorAll(STATIC_FALLBACK_SELECTOR).forEach((el) => el.remove());
  }, []);
}

export function Seo({ meta, path, image = DEFAULT_OG_IMAGE }: SeoProps) {
  useDropStaticFallbackTags();

  const resolvedPath = path ?? meta.path;
  const url = resolvedPath ? `${SITE_URL}${resolvedPath}` : undefined;

  return (
    <Helmet prioritizeSeoTags>
      <title>{meta.title}</title>
      <meta name="description" content={meta.description} />
      {meta.noindex && <meta name="robots" content="noindex, nofollow" />}
      {url && <link rel="canonical" href={url} />}

      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:type" content="website" />
      <meta property="og:title" content={meta.title} />
      <meta property="og:description" content={meta.description} />
      {url && <meta property="og:url" content={url} />}
      <meta property="og:image" content={image} />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={meta.title} />
      <meta name="twitter:description" content={meta.description} />
      <meta name="twitter:image" content={image} />
    </Helmet>
  );
}
