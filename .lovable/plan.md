## Root cause analysis

The flicker and the "+Create → step 1 → bounce to homepage" are two symptoms of the **same systemic issue**: the app commits its first paint with placeholder/initial state, then runs effects that swap to the real state on the next paint. This is a two-paint pattern on every route.

### A. Global page flicker — `useAuth` loading race

`useAuth()` always starts with `user = null` and `loading = true`. Then it asynchronously calls `supabase.auth.getSession()` and flips both. Every page that consumes it commits at least two paints:

- **Index / Pricing / MenuView**: paint 1 shows `<AppHeader user={null}>` → "Log in / Create account" buttons. Paint 2 (after `getSession()` resolves ~30–80 ms later) replaces them with `<UserDropdown>` avatar. Visible header swap on every navigation.
- **MenuLibrary / AccountSettings / AccountBilling**: gate the entire body on `if (authLoading || loading) return <Loader2 />`. Paint 1 is a full-screen spinner, paint 2 is the real page. This is the most obvious "double load" the user reports.
- **LegalPage / Support**: `showAuthButtons={false}` but still pass `user`, so the avatar/no-avatar swap re-renders the header on first auth resolve.

The previous round's fixes (synchronous `isMobile`, statically bundled English) closed two other flicker sources, which **revealed** this remaining one — now it's the only visible double-paint, so it looks worse than before.

The Supabase JS client already persists the session in `localStorage["sb-<ref>-auth-token"]` synchronously. We can read it on the *initial* `useState` lazy initializer and avoid the spinner entirely.

### B. "+Create → step 1 → back to homepage"

In `src/pages/Index.tsx` (effect 3, lines 73–90):

```ts
const [appState, setAppState] = useState<AppState>("hero");

useEffect(() => {
  const state = location.state as { startInput?: boolean; viewMenu?: ... } | null;
  if (state?.viewMenu) { ...; setAppState("output"); navigate(..., { replace, state: {} }); }
  else if (state?.startInput) { setAppState("input"); navigate(..., { replace, state: {} }); }
}, [location, navigate]);
```

When the user clicks +Create on `/menu`, `/pricing`, `/account/*` → `navigate("/", { state: { startInput: true } })`:

1. Index mounts with `appState = "hero"` → **first paint renders `<BookFlipContainer />`** (the hero / "homepage" book animation).
2. Post-paint effect fires → `setAppState("input")` + `navigate("/", { replace, state: {} })` → second paint renders `<InputForm />`.

The user perceives this as "I clicked +Create, briefly saw the homepage book, then got step 1". When combined with the auth-driven header swap happening at the same time, on a slower connection the order can look reversed ("step 1 flashed then I'm back on homepage"). Either way, the underlying defect is the same: **route intent is read post-paint instead of synchronously from `location.state` at mount.**

`MenuView.handleCreateNew` is also broken — it calls `navigate("/")` with no state, so +Create from a saved menu page lands on the hero instead of the input form.

---

## Plan

### 1. Synchronous auth hydration (kills the global flicker)

Rewrite `src/hooks/useAuth.ts` so initial state comes from the persisted Supabase session, not from a post-mount async fetch:

- Add a small helper `getInitialSession()` that reads `localStorage["sb-<project-ref>-auth-token"]` (key derived from `VITE_SUPABASE_PROJECT_ID`), JSON-parses it, and returns `{ session, user }` or `null` synchronously. Wrapped in try/catch so a missing/corrupt token degrades to `null`.
- Seed `useState` lazily:
  ```ts
  const initial = getInitialSession();
  const [session, setSession] = useState(initial?.session ?? null);
  const [user, setUser] = useState(initial?.user ?? null);
  const [loading, setLoading] = useState(false); // never true on mount
  ```
- Keep `onAuthStateChange` for live updates (sign-in/out, token refresh). Drop the redundant `supabase.auth.getSession()` call — `onAuthStateChange` fires `INITIAL_SESSION` synchronously on subscribe and will reconcile if our optimistic read was stale.
- `waitlistStatus` fetch stays async (it's data, not auth) but no longer blocks anything.

Result: every page mounts with the correct `user` on the **first** paint. No header swap, no spinner.

### 2. Remove the full-screen spinner gates that no longer serve a purpose

With auth synchronous, the `authLoading` branch is dead code. Remove the `if (authLoading || loading) return <Loader2 />` gate in:

- `src/pages/MenuLibrary.tsx` — keep only the page-local `loading` (menu fetch) but render it as an in-place skeleton/spinner inside the existing layout, not a full-screen replacement of the page chrome.
- `src/pages/AccountSettings.tsx` — same treatment.
- `src/pages/AccountBilling.tsx` — same treatment.

The header + page shell paint immediately on entry; only the data region shows a spinner. No double-paint of layout.

### 3. Fix Index's route intent — read `location.state` synchronously

Refactor `src/pages/Index.tsx`:

- Compute `initialAppState` and `initialMenuInput` from `location.state` in a `useState` lazy initializer, so the very first render commits the correct screen:
  ```ts
  const initialState = useMemo(() => {
    const s = location.state as { viewMenu?: ...; startInput?: boolean; prefillInput?: MenuInput } | null;
    if (s?.viewMenu)  return { appState: "output", input: s.viewMenu.input_data, menu: s.viewMenu.menu_data, fromLib: true };
    if (s?.startInput) return { appState: "input",  input: s.prefillInput ?? null, menu: null, fromLib: false };
    return { appState: "hero", input: null, menu: null, fromLib: false };
  }, []); // mount-only — subsequent nav handled separately
  ```
- Replace effect 3 with a **one-shot** effect that only clears the consumed `location.state` (`navigate(pathname, { replace: true, state: {} })`) — it no longer flips React state, so there's no second paint.
- While here, wire `prefillInput` (currently sent by `MenuView.handleRegenerate` but never read) into the `InputForm` initial input.

This eliminates the hero → input flash on every +Create click.

### 4. Fix `MenuView.handleCreateNew`

`src/pages/MenuView.tsx` line 107–109 currently does `navigate("/")` without state, so +Create from a saved menu drops the user on the hero. Change it to:

```ts
const handleCreateNew = () => navigate("/", { state: { startInput: true } });
```

Consistent with `MenuLibrary` / `Pricing` / `Account*`.

### 5. Small LanguageProvider tidy

`src/i18n/LanguageContext.tsx`: in the load-language effect, early-return without calling `setTranslations`/`setIsLoading` when `language === "en"` and state already equals `loadingTranslations`. Same-ref `setState` is a no-op today, but the explicit short-circuit makes the intent obvious and prevents future regressions if anyone refactors the seed.

---

## Files touched

- `src/hooks/useAuth.ts` — synchronous session hydration, drop `getSession()` call, `loading` starts false.
- `src/pages/Index.tsx` — lazy initializer for `appState` / `menuInput` / `generatedMenu` / `isFromLibrary` from `location.state`; effect becomes a one-shot history cleaner; honor `prefillInput`.
- `src/pages/MenuView.tsx` — `handleCreateNew` navigates with `{ startInput: true }`.
- `src/pages/MenuLibrary.tsx` — drop `authLoading` from the gate; render the local fetch spinner inline under `<AppHeader />`.
- `src/pages/AccountSettings.tsx` — same.
- `src/pages/AccountBilling.tsx` — same.
- `src/i18n/LanguageContext.tsx` — explicit early-return for English in the load effect.

No backend, schema, RLS, design-token, or i18n-string changes.

## Verification

1. **Visual** — hard-reload `/`, `/menu`, `/pricing`, `/menu/:id`, `/account/settings`, `/account/billing`, `/legal/terms` while signed in *and* while signed out. Header avatar / auth buttons appear on the **first** paint; no spinner-then-content swap.
2. **+Create flow** — from `/menu`, `/pricing`, `/account/settings`, `/account/billing`, and `/menu/:id`, click +Create. Index should render `<InputForm />` immediately with no hero-book frame in between. URL should be `/` with `history.state === {}` after the one-shot cleaner runs.
3. **React DevTools Profiler** — record a navigation to each page. Expect exactly **one** commit per page mount (excluding intentional data-fetch commits inside the body). Previously: 2–3 commits per mount.
4. **Throttled network (Fast 3G)** — repeat #1; the synchronous seed should hold even when network is slow because we never wait on the network for auth on mount.
5. **Existing tests** — `bun run test` (78 tests) must still pass; no test changes required.
