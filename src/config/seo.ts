/**
 * SEO configuration — single source of truth for per-route head metadata.
 *
 * ## Modification Guide
 * - **Copy tweak**: edit `ROUTE_SEO` below. Never hardcode <title>/<meta> in a page.
 * - **New public route**: add an entry here AND to `scripts/generate-sitemap.ts`.
 * - **Private route**: set `noindex: true`; keep it out of the sitemap and make sure
 *   `public/robots.txt` agrees (see the Disallow block there).
 * - **Data Source**: static config; shared-menu pages get their tags from the
 *   `menu-og` edge function (crawler-visible) plus a client-side noindex.
 */

export const SITE_URL = "https://eatae.xyz";
export const SITE_NAME = "Eatae";
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.jpg`;

export interface SeoMeta {
  title: string;
  description: string;
  /** Route path used for canonical/og:url. Omit for dynamic routes. */
  path?: string;
  noindex?: boolean;
}

/** Keys are logical page ids, not raw paths (dynamic routes need a lookup). */
export const ROUTE_SEO = {
  home: {
    title: "Eatae | Balanced Dining, Anywhere You Are",
    description:
      "Tailored menus and fusion recipes built for your location, your time, and the people at your table.",
    path: "/",
  },
  pricing: {
    title: "Pricing Plans | Eatae",
    description:
      "Compare Eatae's Free, Home Chef and Pro Host plans — menu credits, recipes, PDF exports and priority generation.",
    path: "/pricing",
  },
  support: {
    title: "Support & Contact | Eatae",
    description:
      "Get help with Eatae: account questions, billing, menu generation issues and feedback channels.",
    path: "/support",
  },
  library: {
    title: "Your Menu Library | Eatae",
    description: "Every menu you have saved with Eatae, ready to revisit, export or share.",
    path: "/menu",
    noindex: true,
  },
  accountSettings: {
    title: "Account Settings | Eatae",
    description: "Manage your Eatae profile, language preference and account security.",
    path: "/account/settings",
    noindex: true,
  },
  accountBilling: {
    title: "Billing & Subscription | Eatae",
    description: "Review your Eatae plan, usage and billing history.",
    path: "/account/billing",
    noindex: true,
  },
  accountPurchasedMenus: {
    title: "Purchased Menus | Eatae",
    description:
      "View your purchased Eatae menus and restore recently deleted menus with a Menu Pass.",
    path: "/account/purchased-menus",
    noindex: true,
  },
  admin: {
    title: "Admin Toolkits | Eatae",
    description: "Internal Eatae administration tools.",
    noindex: true,
  },
  sharedMenu: {
    title: "Shared Menu | Eatae",
    description: "A personalised menu crafted with Eatae.",
    noindex: true,
  },
  notFound: {
    title: "Page Not Found | Eatae",
    description: "The page you are looking for does not exist.",
    noindex: true,
  },
} satisfies Record<string, SeoMeta>;

/** Legal document slugs rendered by /legal/:type — mirrored in the sitemap script. */
export const LEGAL_SLUGS = ["terms", "privacy", "cookies", "ai-disclaimer", "refund"] as const;

export const LEGAL_SEO: Record<string, { title: string; description: string }> = {
  terms: {
    title: "Terms of Service | Eatae",
    description: "The terms governing your use of Eatae's menu generation service.",
  },
  privacy: {
    title: "Privacy Policy | Eatae",
    description: "How Eatae collects, uses and protects your personal data.",
  },
  cookies: {
    title: "Cookie Policy | Eatae",
    description: "The cookies and local storage Eatae uses, and how to control them.",
  },
  "ai-disclaimer": {
    title: "AI Disclaimer | Eatae",
    description: "How Eatae generates menus and recipes with AI, and the limits of that output.",
  },
  refund: {
    title: "Refund Policy | Eatae",
    description: "Eatae's refund and cancellation terms for paid subscription plans.",
  },
};

/** Routes intentionally kept out of search results and the sitemap. */
export const PRIVATE_PATH_PREFIXES = ["/menu", "/account", "/admin"] as const;
