/**
 * Conflict Engine
 *
 * Pure, side-effect-free evaluator for preference + cooking-method conflicts.
 *
 * ## Modification Guide
 * - **Add a conflict type**: Extend `ConflictType` in `data/preferences/items.ts`
 *   and add a case in `evaluate()` below. Honor the priority order in
 *   `CONFLICT_PRIORITY`.
 * - **Add a derived rule**: Update `DERIVED_RULE_EXPANSIONS` in
 *   `data/preferences/items.ts`. The engine reads it automatically.
 * - **Add a temporal rule**: Implement detection inside `isWithinTemporalWindow()`.
 *   Currently fires for Ramadan based on a simple lunar approximation; replace
 *   with `lunar-typescript` for precision if required.
 *
 * The engine does not perform translation; consumers convert `message` keys to
 * locale text.
 */

import {
  PREFERENCE_ITEMS,
  DERIVED_RULE_EXPANSIONS,
  type PreferenceItem,
  type ConflictType,
} from "@/data/preferences/items";
import { COOKING_METHOD_ITEMS, type CookingMethodItem } from "@/data/cooking-methods/items";

export interface ConflictWarning {
  triggeredBy: string;
  conflictingWith: string[];
  conflictType: ConflictType;
  message: string;
}

export interface ConflictResult {
  disabled: Set<string>;
  warnings: ConflictWarning[];
  autoAdded: Set<string>;
}

/** Higher index = lower priority. Used by Priority Override semantics. */
const CONFLICT_PRIORITY: ConflictType[] = [
  "hardConstraint",
  "medicalConflict",
  "religiousConflict",
  "ethicalConflict",
  "derivedRule",
  "temporalConflict",
  "softPreference",
  "methodCompatibility",
  "redundancy",
  "priorityOverride",
];

function priority(type: ConflictType): number {
  const idx = CONFLICT_PRIORITY.indexOf(type);
  return idx === -1 ? 999 : idx;
}

/** Very rough Hijri/Ramadan window approximation. */
function isWithinRamadan(date: string): boolean {
  if (!date) return false;
  // Ramadan 2026: ~Feb 17 – Mar 18; 2025: Feb 28 – Mar 29.
  // For correctness, replace with a proper Hijri calendar lib.
  const d = new Date(date + "T12:00:00Z");
  if (Number.isNaN(d.getTime())) return false;
  const month = d.getUTCMonth() + 1;
  return month === 2 || month === 3;
}

function isWithinTemporalWindow(itemId: string, date?: string): boolean {
  if (!date) return false;
  if (itemId === "ramadan") return isWithinRamadan(date);
  // Other temporal items (omad, lent) are always evaluated — they don't depend
  // on a calendar window, just on the user opting in.
  return true;
}

/**
 * Evaluate the current selection state and return UI-actionable conflicts.
 *
 * Pure: does not mutate inputs.
 */
export function evaluate(
  selectedPreferenceIds: string[],
  selectedCookingMethodIds: string[],
  allPreferenceItems: PreferenceItem[] = PREFERENCE_ITEMS,
  allCookingMethodItems: CookingMethodItem[] = COOKING_METHOD_ITEMS,
  diningDate?: string
): ConflictResult {
  const disabled = new Set<string>();
  const warnings: ConflictWarning[] = [];
  const autoAdded = new Set<string>();

  // Deduplicate (Redundancy Conflict — silent merge)
  const prefSet = new Set(selectedPreferenceIds);
  const methodSet = new Set(selectedCookingMethodIds);

  // Build id → item lookup
  const prefById = new Map(allPreferenceItems.map((i) => [i.id, i]));
  const methodById = new Map(allCookingMethodItems.map((i) => [i.id, i]));

  // 1. Derived Rule expansion — applied first so downstream rules see them.
  for (const id of prefSet) {
    const expansions = DERIVED_RULE_EXPANSIONS[id];
    if (expansions) {
      for (const exp of expansions) {
        if (!prefSet.has(exp)) autoAdded.add(exp);
      }
    }
  }

  const effectivePrefs = new Set<string>([...prefSet, ...autoAdded]);

  // Track best (highest-priority) conflict per (a,b) item pair for Priority Override.
  const bestConflictPerPair = new Map<string, { type: ConflictType; trigger: string; target: string }>();

  const recordConflict = (trigger: string, target: string, type: ConflictType) => {
    const key = [trigger, target].sort().join("|");
    const prev = bestConflictPerPair.get(key);
    if (!prev || priority(type) < priority(prev.type)) {
      bestConflictPerPair.set(key, { type, trigger, target });
    }
  };

  // 2. Walk every selected item and check its conflictsWith.
  const walk = (
    items: Iterable<string>,
    lookup: Map<string, PreferenceItem | CookingMethodItem>
  ) => {
    for (const id of items) {
      const item = lookup.get(id);
      if (!item || !item.conflictType) continue;
      // Temporal items only fire inside the constraint window.
      if (item.conflictType === "temporalConflict" && !isWithinTemporalWindow(id, diningDate)) {
        continue;
      }
      for (const target of item.conflictsWith) {
        if (effectivePrefs.has(target) || methodSet.has(target)) {
          recordConflict(id, target, item.conflictType);
        }
      }
    }
  };

  walk(effectivePrefs, prefById as Map<string, PreferenceItem | CookingMethodItem>);
  walk(methodSet, methodById as Map<string, PreferenceItem | CookingMethodItem>);

  // 3. Apply per-type behavior, honoring priority.
  for (const { type, trigger, target } of bestConflictPerPair.values()) {
    switch (type) {
      case "hardConstraint":
        disabled.add(target);
        break;
      case "medicalConflict":
        disabled.add(target);
        warnings.push({
          triggeredBy: trigger,
          conflictingWith: [target],
          conflictType: type,
          message: "conflicts.medical",
        });
        break;
      case "religiousConflict":
        warnings.push({
          triggeredBy: trigger,
          conflictingWith: [target],
          conflictType: type,
          message: "conflicts.religious",
        });
        break;
      case "ethicalConflict":
        disabled.add(target);
        warnings.push({
          triggeredBy: trigger,
          conflictingWith: [target],
          conflictType: type,
          message: "conflicts.hard",
        });
        break;
      case "softPreference":
        warnings.push({
          triggeredBy: trigger,
          conflictingWith: [target],
          conflictType: type,
          message: "conflicts.softPreference",
        });
        break;
      case "methodCompatibility":
        warnings.push({
          triggeredBy: trigger,
          conflictingWith: [target],
          conflictType: type,
          message: "conflicts.method",
        });
        break;
      case "temporalConflict":
        warnings.push({
          triggeredBy: trigger,
          conflictingWith: [target],
          conflictType: type,
          message: "conflicts.medical",
        });
        break;
      case "derivedRule":
      case "redundancy":
      case "priorityOverride":
        // No additional UI signal beyond the autoAdded set.
        break;
    }
  }

  return { disabled, warnings, autoAdded };
}
