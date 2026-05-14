# Step 1 — Location & Budget Fixes

## 1. Location field — restore click-dropdown and live predictions

### Root cause
`src/components/LocationInput.tsx` only opens the suggestions dropdown when `useFallback === true`:
```ts
onFocus={() => useFallback && nominatim.setShowSuggestions(true)}
```
`useFallback` is initialized to `false` and only flips to `true` inside an effect that reacts to `googleError`. Today `VITE_GOOGLE_PLACES_API_KEY` is **not present in `.env`**, so:
- Google Places never loads (no autocomplete dropdown while typing).
- `useGooglePlaces` does call `setError("Google Places API key not configured")`, which eventually flips `useFallback` — but only after the first render, and several focus paths still don't reliably re-open the panel (e.g. clicking before the effect commits, or after a clear).

There is also a layout bug: the fallback dropdown is `absolute` with no `top` offset, so it anchors to the top of the `relative` container (overlapping the label) instead of dropping below the input.

### Fix (frontend only, `src/components/LocationInput.tsx` + small touch-up in `useNominatimSearch.ts`)
1. Initialize `useFallback` synchronously from `!import.meta.env.VITE_GOOGLE_PLACES_API_KEY`, so the Nominatim flow is active on first paint when no key is configured (current production state). Keep the existing `googleError` effect as a runtime safety net.
2. In the `onFocus` handler, always open suggestions when `useFallback` is true — even if the input is empty — so the bilingual default city list reappears on click. Also re-open on `onClick` (covers focus-already-set cases after clearing).
3. In the dropdown JSX, position with `top-full left-0 mt-1` (and remove the layout-breaking implicit anchoring) so the panel drops directly below the input regardless of the label height.
4. `useNominatimSearch.handleInputChange`: keep current debounce, but also `setShowSuggestions(true)` when `enabled` is true even if input is cleared, so defaults stay visible while typing/erasing.

No business logic, i18n keys, or backend code changes.

## 2. Budget per Person — symbol/value spacing

### Root cause
`src/components/InputForm.tsx` (~line 318):
```tsx
<span className="absolute left-4 top-1/2 -translate-y-1/2 text-stone">
  {currencySymbol}
</span>
<Input ... className="h-12 pl-10 ..." />
```
Padding (`pl-10` = 40px) is fixed, so multi-character codes like `COL$`, `MX$`, `R$`, `kr` collide with the value. The value also stays left-aligned, which makes large numbers (`15000`) press into the symbol.

### Fix (frontend only, `src/components/InputForm.tsx`)
1. Wrap the symbol in a measured container: change to `inline-flex` with `min-w-[3.25rem]` (room for up to ~5 glyphs) and `pr-2`, plus `pointer-events-none`, `tabular-nums`, `font-medium`.
2. Bump the input padding from `pl-10` to `pl-[var(--budget-symbol-pad)]` with the CSS var defaulting to `3.5rem` (56px) — covers `COL$`, `MX$`, `kr`, `S/`, etc., while still snug for `$`.
3. Right-align the numeric value via `text-right pr-3 tabular-nums` so the digits never crowd the symbol regardless of length, and visually balance with the Currency selector to the right.
4. Verify at the current preview viewport (961×680) and a narrow mobile width (375) that nothing wraps or clips.

No changes to validation, currency detection, or token configuration.

## Files touched
- `src/components/LocationInput.tsx` — initialize fallback synchronously, broaden focus/click open conditions, reposition dropdown with `top-full`.
- `src/hooks/useNominatimSearch.ts` — minor: ensure `setShowSuggestions(true)` on focus/clear when fallback is enabled.
- `src/components/InputForm.tsx` — restructure budget input symbol slot + right-align value.

## Verification
- Run `bunx vitest run` (existing 48 tests should remain green; no logic changes).
- Manual: open `/` → Start → click Location (defaults appear), type "Bog" (Nominatim suggestions arrive), pick Colombia → Budget shows `COL$` with comfortable gap and right-aligned `15000`.
