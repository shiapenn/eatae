# Step 2 Expansion — Implementation Plan

I'll execute the upgrade spec exactly as written, in the prescribed rollout order. Each phase ships independently; only Phase 4 is user-visible.

## Guardrails (apply to every phase)
- Canonical taxonomy = the draft tables (categories, items, conflicts).
- Legacy fields `devices`, `allergens`, `restrictions` are **preserved** as permanent aliases — saved menus and in-flight API clients must keep working.
- Paywall rules unchanged: `PREMIUM_DEVICES` gating + 3-preference cap for free/anon users (now counted across all categories + custom).
- New data files are pure TS (no React, no Supabase). Item `id` = i18n key.
- Existing `DEVICES` / `PREMIUM_DEVICES` constants in `src/types/menu.ts` stay untouched; the new registry is additive.

---

## Phase 1 — Data Registries (no UI change)
New files:
- `src/data/preferences/categories.ts` — `PREFERENCE_CATEGORIES` (11 entries, in spec order) + `PreferenceCategoryId` union + `EnforcementLevel` type.
- `src/data/preferences/items.ts` — `PREFERENCE_ITEMS` populated from the draft's Preference Items table (~50 items) + `getItemById`. Includes legacy compat items (`buddhist`, `lent`) mapped per the spec's notes.
- `src/data/cooking-methods/categories.ts` — `COOKING_METHOD_CATEGORIES` (8 entries).
- `src/data/cooking-methods/items.ts` — `COOKING_METHOD_ITEMS` (41 items, ids match existing `DEVICES`, `isPremium` mirrors current `PREMIUM_DEVICES`) + `getCookingMethodById`, `getCookingMethodsByCategory`.
- `src/lib/conflictEngine.ts` — pure `evaluate(...)` implementing the 10 conflict types in priority order, plus the 3 derived-rule expansions (`vegan`, `jain`, `celiacDisease`). Full JSDoc + Modification Guide.
- `supabase/functions/_shared/taxonomy.ts` — Deno-side mirror (categories + items for both prefs and cooking methods) with inline type defs (no frontend imports) + `hydratePreferencesByCategory` helper used by the Edge shim. README comment documenting the manual sync contract.

## Phase 3 — i18n (run before Edge so coverage test gates everything)
- `src/i18n/locales/en.json`: add the 11 category labels, all new item keys listed in Task 3.1, custom-entry strings (`custom`, `customPlaceholder`, `addCustom`), new `cookingMethods` block with 8 category labels, `conflicts.*` message templates, `form.cookingMethods`. Existing `equipment` block stays.
- `src/i18n/locales/zh.json`: mirror every added/changed key (Simplified Chinese), no drift.
- `src/i18n/types.ts`: no edit (inferred from `en.json`).
- `src/__tests__/i18nCoverage.test.ts`: enforces every registry id has EN+ZH keys and EN/ZH key sets match exactly. Must pass before Phase 2 merges.

## Phase 2 — Edge Function Updates
- `supabase/functions/generate-menu/types.ts`: add the 6 new optional fields (`cookingMethods`, `customCookingMethods`, `preferencesByCategory`, `customPreferences`, `ethicalDiet`, `spiceTolerance`) — legacy fields untouched.
- `supabase/functions/generate-menu/validation.ts`: extend Zod schema with the same fields and bounds from the spec, `.refine()` that `preferencesByCategory` keys are valid category ids, and a cross-field `.refine()` rejecting payloads with >60 total unique preference selections.
- `supabase/functions/generate-menu/prompt-engineer.ts`: replace `categorizeDietary()` and the hardcoded `religiousIds/ethicalIds/fastingIds` with category-driven lookup from `_shared/taxonomy.ts`; replace static `DIETARY_RULES` with `buildDietaryRules(preferencesByCategory, customPreferences)` using enforcement-level wording; expand derived rules server-side; emit custom entries inside a `USER_CUSTOM` fenced block after `sanitizeForPrompt()`; switch equipment line to `input.cookingMethods ?? input.devices` in both system + user prompts; expand `allergenLabels`/`restrictionLabels` for all new ids.
- `supabase/functions/generate-menu/index.ts`: add the legacy→new migration shim immediately after validation (calls `hydratePreferencesByCategory`, copies `devices` → `cookingMethods`). No other changes.

## Phase 4 — Frontend Refactor (user-visible flip)
- `src/types/menu.ts`: add 6 optional fields mirroring Phase 2; keep `devices`/`allergens`/`restrictions` as permanent aliases.
- `src/hooks/usePreferences.ts`: new `DietaryPreferences` shape (`byCategory`, `custom`, plus legacy aliases); idempotent migration in `loadPreferences()` that folds legacy `{allergens, restrictions}` into `byCategory` via the taxonomy mapping then persists; new methods `updateByCategory`, `updateCustom`, `clearCategory`; updated `clearAll`; `activeCount` summed across all categories + custom; `updateAllergens`/`updateRestrictions` kept as deprecated wrappers.
- `src/components/ui/CustomChipInput.tsx` (new): `+ Custom` chip → inline input; Enter/blur sanitizes (no `<>`, trimmed, ≤80 chars) and emits; Escape resets; same chip styling as existing toggles.
- `src/components/PreferencesAccordion.tsx`: full refactor — outer accordion preserved; inside, one collapsible sub-section per category from the registry; single-select semantics for `ethicalLifestyleDiets` and `spiceTolerance` (radio behavior + `aria-checked`); `<CustomChipInput>` per category writing to `custom[categoryId]`; `evaluate()` called on every change — disabled items greyed/`disabled`, warning items get amber dot, `autoAdded` items rendered as read-only "derived" chips; warning banner sources its messages from `evaluate()` (the hardcoded `ALLERGEN_IDS`, `RESTRICTION_CATEGORIES`, `CONFLICTS` are removed); new props `onPreferencesChange(byCategory, custom)` + `maxPreferences` + `onLimitExceeded`.
- `src/components/EquipmentAccordion.tsx`: internally renamed to `CookingMethodsAccordion` but the file + `EquipmentAccordion` export stay for one release; chips grouped by `COOKING_METHOD_CATEGORIES`, all collapsed by default, per-section count badge; crown badge driven by registry `isPremium` (must produce identical paywall gating); `<CustomChipInput>` per category appending to `customCookingMethods`; conflicts surfaced via shared state/prop with `PreferencesAccordion`; new props `customCookingMethods` + `onCustomCookingMethodsChange`.
- `src/components/InputForm.tsx`: extend `input` state with the 4 new fields; replace `handleDevicesChange` with `handleCookingMethodsChange` (same paywall behavior, registry-driven, writes both `cookingMethods` and `devices`); replace `handlePreferencesChange(allergens, restrictions)` with `handlePreferencesChange(byCategory, custom)` that also derives legacy `allergens` / `restrictions` for backward compat; `maxPreferences=3` cap counted as `Σ byCategory + Σ custom`; pass both `selectedDevices={input.cookingMethods}` and the existing prop to `EquipmentAccordion` for one release.

## Phase 5 — Storage
- New Supabase migration `add_cooking_methods_column`:
  - `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cooking_methods jsonb DEFAULT '{}'::jsonb` + column COMMENT.
  - Backfill `dietary_preferences` rows that still have the legacy shape into the new `{byCategory, custom, accordionExpanded, allergens, restrictions}` envelope (only the `allergens` array can be moved at SQL level; per-id restriction routing happens in the `usePreferences` migration shim from Phase 4).
- `saved_menus`: no schema change. Edge shim (Phase 2) + frontend shim (Phase 4) cover legacy payloads.

## Phase 6 — Tests (gate the merge)
- `src/__tests__/conflictEngine.test.ts`: every conflict type, priority override, derived expansion (`vegan` → noDairy/noEggs/noFish/noShellfish), temporal (`ramadan` windowed), redundancy dedup, single-select enforcement, no input mutation.
- `src/__tests__/preferencesMigration.test.ts`: legacy `{allergens, restrictions}` folds correctly into `byCategory`, idempotent, new-shape passes through, unknown ids land in `ingredientExclusions` with a console warning.
- `supabase/functions/generate-menu/__tests__/prompt-engineer.test.ts` (Deno): legacy payload still produces a valid prompt; new categorized payload emits correct enforcement wording; custom entries sanitized + appear in `USER_CUSTOM`; `vegan` triggers derived exclusions in the prompt; `ramadan` appears only when `input.date` is inside the Hijri window; prompt never empty when `hasAny`.

## Rollout Order
`Phase 1 → Phase 3 (coverage test green) → Phase 2 → Phase 4 → Phase 5 → Phase 6`.
Phases 1+2+3 are dark-launch safe. Phase 4 is the user-visible flip. Phase 5 can be deferred until Phase 4 is stable.

## Out of Scope (deferred per spec)
- Normalized relational preference/cooking-method tables.
- Server-side tier enforcement of the 3-preference cap.
- Renaming `EquipmentAccordion.tsx` on disk (kept one release for import safety).
- PDF/export rendering of the new preference fields.

## Risk register
- **Saved-menu replay**: covered by Edge + frontend shims; `preferencesMigration.test.ts` is the safety net.
- **Free-tier cap regression**: counted from `byCategory + custom`; explicit assertion in InputForm refactor.
- **Premium gating drift**: cooking-methods registry sets `isPremium` from the same source as `PREMIUM_DEVICES`; we keep the old constant in `menu.ts` untouched.
- **i18n drift**: `i18nCoverage.test.ts` blocks merge.
- **Edge backward compat**: legacy `devices/allergens/restrictions` payloads have explicit tests in `prompt-engineer.test.ts`.
- **Prompt injection via custom text**: routed through `sanitizeForPrompt()` and isolated in a `USER_CUSTOM` fenced block.
