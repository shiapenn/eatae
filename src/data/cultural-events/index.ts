/**
 * Cultural Events Module
 * Unified interface for atmosphere selection combining festivals and solar terms
 *
 * ## Modification Guide
 * - **Design Tweak**: Visual tokens are resolved via `visualIdentity.ts`.
 *   Change color accents by editing `COLOR_PALETTES` in design-tokens.
 * - **Logic Swap**: `getAtmosphereOptions` orchestrates festivals + solar terms.
 *   Modify thresholds or sorting here; underlying data lives in `calendar/`.
 * - **Data Source**: Combines `festivals.ts` and `solarTerms.ts` outputs.
 *   The deduplication logic prefers festivals over solar terms for shared names.
 */

import { toUTC8 } from "../calendar/calendarCore";
import { getFestivalsNearDate } from "../calendar/festivals";
import { getSolarTermsNearDate, buildSolarTermDateMap } from "../calendar/solarTerms";
import {
  VisualIdentity,
  getFestivalVisualIdentity,
  getSolarTermVisualIdentity,
  resolveVisualIdentity,
} from "./visualIdentity";
import { COLOR_PALETTES } from "../design-tokens/colors";

/**
 * Fallback HSL palette accents used when no visual identity matches an event.
 * Named so audits and reviewers can distinguish intentional fallbacks from
 * accidental raw triplets. See src/data/design-tokens/README.md.
 */
const FALLBACK_FESTIVAL_ACCENT = "0 70% 50%"; // generic festive red
const FALLBACK_SOLAR_TERM_ACCENT = "120 40% 50%"; // generic seasonal green

/**
 * Unified atmosphere option for UI display
 */
export interface AtmosphereOption {
  id: string;
  name: string;
  nameCn: string;
  description: string;
  type: "festival" | "term";
  motif: string;
  colorAccent: string; // HSL format for backwards compatibility
  daysAway: number;
  visualIdentity?: VisualIdentity;
}

/**
 * Cache for solar term dates by year
 */
const solarTermDateCache = new Map<number, Map<string, Date>>();

function getCachedSolarTermDates(year: number): Map<string, Date> {
  if (!solarTermDateCache.has(year)) {
    solarTermDateCache.set(year, buildSolarTermDateMap(year));
  }
  return solarTermDateCache.get(year)!;
}

/**
 * Get atmosphere options based on selected date
 * This is the main function used by SeasonalAtmosphereSelector
 */
export function getAtmosphereOptions(
  selectedDate: Date,
  thresholdDays: number = 14,
  pastDays: number = 3
): AtmosphereOption[] {
  const utc8Date = toUTC8(selectedDate);
  const year = utc8Date.getFullYear();

  // Get cached solar term dates for festival calculations
  const solarTermDates = getCachedSolarTermDates(year);

  // Get nearby festivals
  const festivals = getFestivalsNearDate(selectedDate, thresholdDays, pastDays, solarTermDates);

  // Get nearby solar terms
  const solarTerms = getSolarTermsNearDate(selectedDate, thresholdDays, pastDays);

  // Convert to unified AtmosphereOption format
  const options: AtmosphereOption[] = [];

  // Add festivals
  for (const occurrence of festivals) {
    const visualIdentity = getFestivalVisualIdentity(occurrence.festival.id);
    const colorPalette = visualIdentity ? COLOR_PALETTES[visualIdentity.colorPaletteId] : null;

    options.push({
      id: `festival-${occurrence.festival.id}`,
      name: occurrence.festival.name,
      nameCn: occurrence.festival.nameCn,
      description: occurrence.festival.description,
      type: "festival",
      motif: visualIdentity?.symbolId || "celebration",
      colorAccent: colorPalette?.primary || FALLBACK_FESTIVAL_ACCENT,
      daysAway: Math.abs(occurrence.daysAway),
      visualIdentity: visualIdentity ?? undefined,
    });
  }

  // Add solar terms
  for (const occurrence of solarTerms) {
    const visualIdentity = getSolarTermVisualIdentity(occurrence.term.id);
    const colorPalette = visualIdentity ? COLOR_PALETTES[visualIdentity.colorPaletteId] : null;

    options.push({
      id: `term-${occurrence.term.id}`,
      name: occurrence.term.name,
      nameCn: occurrence.term.nameCn,
      description: occurrence.term.description,
      type: "term",
      motif: occurrence.term.motif,
      colorAccent: colorPalette?.primary || FALLBACK_SOLAR_TERM_ACCENT,
      daysAway: Math.abs(occurrence.daysAway),
      visualIdentity: visualIdentity ?? undefined,
    });
  }

  // Handle duplicate events (Qingming, Dongzhi exist as both festival and term)
  // Keep the festival version when they occur on the same day
  const deduped = deduplicateOptions(options);

  // Sort by actual date (daysAway) and priority (festivals first)
  deduped.sort((a, b) => {
    // Primary: sort by days away
    if (a.daysAway !== b.daysAway) return a.daysAway - b.daysAway;
    // Secondary: festivals first
    if (a.type !== b.type) return a.type === "festival" ? -1 : 1;
    return 0;
  });

  // Return top options (limit to prevent UI clutter)
  return deduped.slice(0, 4);
}

/**
 * Deduplicate options where the same event exists as both festival and term
 */
function deduplicateOptions(options: AtmosphereOption[]): AtmosphereOption[] {
  // Map of nameCn -> best option
  const byName = new Map<string, AtmosphereOption>();

  for (const opt of options) {
    const existing = byName.get(opt.nameCn);

    if (!existing) {
      byName.set(opt.nameCn, opt);
      continue;
    }

    // If same Chinese name, prefer festival over term (has more cultural significance)
    if (existing.type === "term" && opt.type === "festival") {
      byName.set(opt.nameCn, opt);
      continue;
    }

    // If both same type, prefer closer date
    if (opt.daysAway < existing.daysAway) {
      byName.set(opt.nameCn, opt);
    }
  }

  return Array.from(byName.values());
}

/**
 * Get atmosphere name for display (English poetic name)
 */
export function getAtmosphereName(option: AtmosphereOption): string {
  // Use the English name directly
  return option.name;
}

/**
 * Get the visual identity for an atmosphere option
 */
export function getVisualIdentityForOption(option: AtmosphereOption): VisualIdentity | null {
  if (option.visualIdentity) {
    return option.visualIdentity;
  }

  // Fallback: look up from ID
  const [type, ...idParts] = option.id.split("-");
  const eventId = idParts.join("-");

  if (type === "festival") {
    return getFestivalVisualIdentity(eventId);
  } else if (type === "term") {
    return getSolarTermVisualIdentity(eventId);
  }

  return null;
}

export { resolveVisualIdentity };
