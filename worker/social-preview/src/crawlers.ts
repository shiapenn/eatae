/**
 * Crawler allowlist.
 *
 * ## Modification Guide
 * - **Add a bot**: append a lowercase substring to `CRAWLER_UA_TOKENS`. Matching is
 *   a case-insensitive substring test against the raw User-Agent.
 * - **Logic swap**: this is deliberately an allowlist, never a heuristic. Anything
 *   not listed here is treated as a human and redirected to the SPA untouched.
 */

export const CRAWLER_UA_TOKENS: readonly string[] = [
  "twitterbot",
  "slackbot", // covers Slackbot-LinkExpanding
  "facebookexternalhit",
  "facebookcatalog",
  "whatsapp",
  "linkedinbot",
  "discordbot",
  "telegrambot",
  "googlebot",
  "google-inspectiontool",
  "bingbot",
  "pinterest",
  "redditbot",
  "embedly",
  "skypeuripreview",
  "vkshare",
  "applebot",
  "mastodon",
  "bluesky",
];

export function isCrawler(userAgent: string | null): boolean {
  if (!userAgent) return false;
  const ua = userAgent.toLowerCase();
  return CRAWLER_UA_TOKENS.some((token) => ua.includes(token));
}
