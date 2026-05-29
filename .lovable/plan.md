# Plan — Three fixes after Step 2 Expansion

## 1. Unify "Clear" interaction on Cooking Methods

Make `EquipmentAccordion` match `PreferencesAccordion` semantics: no global Clear button; each open category gets its own Clear that wipes only that category's selections (canonical + custom).

Changes to `src/components/EquipmentAccordion.tsx`:
- Remove the top-level Clear button (lines 131–144).
- Replace `clearAll` with `clearCategory(categoryId)` — filters `selectedDevices` down to ids not in that category and clears that category's custom entries.
- Inside the open-category panel (after line 173, before the chip grid), render the same right-aligned Clear button used by Preferences, only when `subCount + customCount > 0`.
- Track customs per-category. Currently `customCookingMethods: string[]` is flat — switch to `Record<categoryId, string[]>` to support per-category clear. Add a one-shot migration in `InputForm.handleCustomCookingMethodsChange` so existing flat arrays load as `{ other: [...] }` (no DB change; payload only).
  - Update `MenuInput.customCookingMethods` type and the edge function `types.ts` / migration shim to accept both shapes (string[] is folded into a single bucket).

No new strings — reuse `prefT.clear` and `prefT.selected` (already wired).

## 2. Token + consistency audit of new front-end code

Targeted re-read of the four files added/edited this round:

- `src/components/EquipmentAccordion.tsx`
- `src/components/PreferencesAccordion.tsx`
- `src/components/ui/CustomChipInput.tsx`
- `src/hooks/usePreferences.ts`

Concrete fixes already identified:

1. **Conflict warning contrast** (PreferencesAccordion line 175): `bg-warning-subtle` + `text-warning-foreground` is wrong — `--warning-foreground` is ink-on-amber/white and unreadable on the subtle background. Switch to `text-charcoal`. Icon stays `text-warning`.
2. **Tooltip body** (EquipmentAccordion line 218): `text-stone-light` on a `bg-charcoal` tooltip fails AA. Use `text-ivory/80` (semantic).
3. **Custom chip selected style**: both accordions use `bg-charcoal/90` for custom chips while canonical selected chips use `bg-charcoal`. Make them identical (`bg-charcoal`) to avoid two visual "selected" treatments.
4. **`text-warning-foreground` removal** from the warning row (item 1 above) is the only token correction; everything else already maps through semantic vars.
5. **DRY**: extract the chip class string (`px-3 py-1.5 text-sm rounded-full border …`) into a single `chipClasses(state)` helper in `CustomChipInput.tsx` (or a sibling util) and reuse in both accordions — eliminates three copies and guarantees parity.
6. **`usePreferences` write storm**: `loadPreferences` re-writes the migrated payload to Supabase on every mount even when unchanged. Gate the write behind a `wasMigrated` flag (only persist when the migrated shape differs from the loaded shape).
7. **`PreferencesAccordion` upward sync** (lines 79–81): the `useEffect` fires `onPreferencesChange` on every render where `preferences.byCategory/custom` identities change — including the initial hydrate from Supabase, which then calls `setInput` in `InputForm` and causes a second paint. Wrap the parent callback in a `useRef`-stable identity (already memoized) and skip the first emit until `isLoading === false` to avoid the redundant write.

## 3. Diagnose & fix the global "page flicker on entry"

The flicker is visible on every route, including pages untouched this round, which points to shared mount-time work rather than per-page code. Investigation will rank these candidates in order:

| # | Suspect | Why it flickers | How to test |
|---|---------|----------------|-------------|
| A | `useIsMobile()` returns `false` on first render, then the effect runs synchronously and may flip to `true`. `AppHeader` renders **either** the desktop nav **or** the mobile drawer based on this value — so on mobile the desktop nav paints for one frame, then is replaced. | Add a `console.count("AppHeader render")` and view in mobile viewport. Confirms double-render. | 
| B | `LanguageProvider` starts with synchronous English (`loadingTranslations`), then async `loadTranslations("en")` resolves and calls `setTranslations`, producing a second render with a new `t` reference. Every consumer (every page) re-renders once after mount. | DevTools React profiler: every page records two commits, second commit ~0–50ms after mount with identical output. |
| C | Page sections use `opacity-0 animate-fade-up`. The class sets `opacity: 0` initially and the CSS animation fades to 1. If the animation is interrupted by an immediate re-render (caused by A or B), the element resets to `opacity: 0` and replays — visible flash. | Disable the animation locally and observe whether the flicker disappears. |
| D | `usePreferences.loadPreferences` calls `setIsLoading(true)` on mount, then `setIsLoading(false)` after the network round-trip. `InputForm` does not gate on it, but if any future caller does, it flickers. Not the cause now but worth confirming. | Search for `usePreferences()` consumers (currently only `PreferencesAccordion`). |

### Most likely root cause

**A + C in combination**, with B amplifying it on slow connections. `useIsMobile` initializes to `false` (`!!undefined`), so on mobile the desktop nav paints once, then the effect runs and the mobile drawer replaces it. On desktop the `t` reference change from B re-mounts elements whose `key` depends on translated strings (none today — but `animate-fade-up` re-triggers because Vite HMR + StrictMode double-invokes effects in dev).

### Fix

1. `src/hooks/use-mobile.tsx` — initialize state with the real value synchronously:
   ```ts
   const [isMobile, setIsMobile] = useState(() =>
     typeof window !== "undefined"
       ? window.innerWidth < MOBILE_BREAKPOINT
       : false
   );
   ```
   Remove the `boolean | undefined` union and the `!!isMobile` cast. This kills the desktop-then-mobile flash on phones.
2. `src/i18n/LanguageContext.tsx` — when `translations` is null, **and** the requested language is `en`, return the synchronously-imported `enTranslations` directly and skip the async load (it's already in the bundle). For non-English, keep the async path but seed `translations` with `enTranslations` so first paint is final-shape. Removes one commit per page.
3. `src/index.css` — change `.animate-fade-up` to `animation-fill-mode: both` and remove `opacity: 0` from the inline `opacity-0` class on page sections; let the keyframe own the initial state. Prevents the fade from "restarting" if a re-render briefly re-applies the class. (Lower priority — only needed if 1 + 2 don't fully resolve.)

### Verification method

- **Repro harness**: open each page (`/`, `/menu`, `/pricing`, `/account/settings`, `/account/billing`, `/legal/privacy`, `/support`) with React DevTools Profiler recording. Before the fix, each route shows ≥ 2 root commits within the first 100 ms with visibly identical DOM. After the fix, exactly 1 commit per route.
- **Visual check**: load each page with browser throttling = "Fast 3G" and confirm no nav/header reshuffle.
- **Mobile check**: emulate iPhone viewport; the mobile drawer button must be the only header control painted (no desktop nav frame).
- **Automated**: add a Vitest snapshot test asserting `AppHeader` renders only the mobile branch when `useIsMobile()` is mocked to `true`, and only desktop when `false`, with no `undefined` intermediate.

## Out of scope

- No backend / RLS / schema changes.
- No new i18n keys.
- No design-system token additions; only re-mapping existing semantic tokens.
