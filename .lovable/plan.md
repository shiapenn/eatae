# Homepage Hero Layer — Fix Plan

## Root Cause Summary

| # | Issue | Root Cause |
|---|-------|-----------|
| 1 | `PageFlipIndicator` + `LegalFooter` overflow viewport | `Hero`, `Manifesto`, and `BookFlipContainer` each force `height: 100dvh`. Combined with the fixed `AppHeader` (`pt-16` = 64px) + `LegalFooter` rendered *after* the hero, total height = 64px + 100dvh + footer, which always exceeds the viewport. |
| 2 | Hover animation on indicator gets clipped | `PageFlipIndicator` is `position: fixed`, but its ancestor `BookFlipContainer` has `overflow: hidden` **and** a child uses `transform: rotateY(...)`. A 3D-transformed ancestor establishes a *containing block* for `fixed` descendants, so the indicator is clipped to the hero box and its hover scale (`group-hover:w-14 h-14`) is cropped at the corner. |
| 3 | Manifesto close button below the fold | Same as #1 — `Manifesto` is forced to `100dvh`, header + footer push the close button off-screen. |
| 4 | Trust indicators too small / poor breakpoint adaptation | Uses `text-[10px] xs:text-xs` (≈10–12px), single flex row that wraps awkwardly at tablet widths; no semantic spacing scale. |
| 5 | Static SVG starburst background | `Hero` uses an inline base64 SVG pattern with no interactivity. Needs a pointer-driven radial gradient that follows the cursor. |

## Proposed Solution

### 1. Make the hero/manifesto fit available viewport (Issues 1 & 3)

Stop using `100dvh` inside the hero & manifesto. Let the parent flex layout in `Index.tsx` decide.

- `Index.tsx`: when `appState === "hero"`, render the layout so children fill `100dvh - header - footer` via flex (`flex-1 min-h-0`), instead of `min-h-screen` + child `100dvh`.
- `BookFlipContainer.tsx`: replace `style={{ height: "100dvh" }}` with `h-full min-h-0 flex-1`.
- `Hero.tsx` and `Manifesto.tsx`: replace `height: 100dvh` with `h-full` and keep `flex flex-col items-center justify-center`. Internal vertical rhythm uses existing spacing tokens (`gap-*`, `mb-*`); reduce manifesto's vertical paragraph spacing one step at `sm` so the close button stays inside the available area on shorter laptops.
- `LegalFooter` stays where it is (rendered by `Index.tsx` after the flex region) and will now sit flush against the bottom edge.

### 2. Un-clip the PageFlipIndicator (Issue 2)

Two coordinated changes:

- **Lift the indicator out of the 3D-transformed subtree.** Render `<PageFlipIndicator />` directly inside `BookFlipContainer`'s root (a sibling of the two flipping pages), not inside the page that rotates. This removes the transformed ancestor from its containing-block chain.
- **Allow the hover bloom to escape the corner.** Drop `overflow-hidden` on the `BookFlipContainer` root and instead put `overflow-hidden` only on the two flipping page wrappers (which actually need to mask their backface). The indicator now lives in an un-clipped layer.
- Keep z-index via the existing `z-raised` token; no hardcoded numbers.

### 3. Trust indicators — responsive + readable (Issue 4)

In `Hero.tsx`, replace the trust row with a token-aligned, properly-adaptive layout:

- Base font: `text-xs sm:text-sm` (12 → 14px) instead of `text-[10px]`.
- Layout: `grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6 lg:gap-10` so each indicator occupies its own column on tablet+ and stacks cleanly on mobile — no more awkward two-line wrap.
- Use `text-stone` and `bg-gold` tokens already in use; bullet dots become `w-1.5 h-1.5` consistently.
- Tighten top margin on small screens (`mt-6 sm:mt-10`) so the row doesn't push content off the viewport.

### 4. Cursor-following radial background (Issue 5)

Replace the static SVG pattern in `Hero.tsx` with a new presentational component `HeroAuraBackground` (under `src/components/`) that:

- Tracks pointer position via `pointermove` on its own absolutely-positioned layer (no global listener, throttled with `requestAnimationFrame`).
- Stores `x`, `y` as CSS variables (`--aura-x`, `--aura-y`) on the root element — no React re-renders per frame.
- Renders the effect via a single `radial-gradient(circle at var(--aura-x) var(--aura-y), hsl(var(--gold) / 0.18), hsl(var(--gold) / 0.06) 25%, transparent 60%)` so colors come 100% from existing semantic tokens (`--gold`, `--background`).
- Adds a secondary slower-decaying layer (`hsl(var(--primary) / 0.05)`) for a smooth "trail" feel via CSS `transition: background-position 600ms ease-out` on the gradient origin.
- Honors `prefers-reduced-motion`: falls back to a static centered radial gradient.
- Default state (no pointer / touch device): gradient centers at 50% 50% so the background still reads as intentional.

The component sits at `absolute inset-0 -z-0 pointer-events-none` behind the hero content. No hardcoded hex values — all colors are HSL token references.

## Technical Notes (for engineers)

- Files touched: `src/pages/Index.tsx`, `src/components/BookFlipContainer.tsx`, `src/components/Hero.tsx`, `src/components/Manifesto.tsx`, `src/components/PageFlipIndicator.tsx`, plus new `src/components/HeroAuraBackground.tsx`. `LegalFooter.tsx`, `index.html`, and `navigation-menu.tsx` need no changes.
- Containing-block fix relies on the CSS rule that `transform`, `perspective`, `filter`, and `will-change: transform` on an ancestor break `position: fixed`. Lifting the indicator above the rotating subtree is the canonical fix.
- Keep `100dvh` only on the outer hero shell in `Index.tsx` (for the homepage route) — the inner book becomes `flex-1 min-h-0` so footer + header are subtracted automatically.
- All new spacing/colors come from `tailwind.config.ts` tokens; ESLint raw-color guard remains green.
- No business logic, i18n keys, or data contracts change.

## Out of Scope

- AppHeader styling, language dropdown, legal modal contents.
- Behavior of the flip animation timing / reduced-motion fallback (kept as-is).
