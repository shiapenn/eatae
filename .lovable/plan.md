## Root causes

1. **Viewport boundary mismatch.** `BookFlipContainer`, `Hero`, and `Manifesto` are each sized to `100dvh`. They render inside `<div className="...pt-16">` under a fixed `AppHeader`, so the page is effectively `header height + 100dvh + footer` tall — the bottom of every full-bleed child sits below the fold. This pushes `PageFlipIndicator` and the Manifesto close button out of view.
2. **Header height is also responsive** (`h-14` mobile, `h-16` ≥sm) but the layout offset is hard-coded `pt-16`, leaving an 8px gap on mobile.
3. **3D-transform clip.** `PageFlipIndicator` is rendered as a child of the Hero page wrapper, which has `transform-style: preserve-3d` + `rotateY(...)`. A transformed ancestor establishes a containing block for `position: fixed` and Intercepts it. Combined with `overflow: hidden` on the parent and the indicator's own inner `overflow-hidden`, the hover curl expansion is clipped.
4. **Trust Indicators** rely on the non-standard `xs:` breakpoint with sub-12px font sizes (`text-[10px]`), and stack/wrap inconsistently across mobile/tablet/desktop.
5. **Background pattern** is a static SVG starburst — no interactivity.

---

## Solution overview

Adopt the uploaded `Hero Viewport & Interaction Layer` spec, adapted to this codebase's actual header heights and token names.

### A. Single source of truth for header height

`**src/tokens/primitives.css**` — add a layout section:

```css
:root {
  /* Layout geometry — matches AppHeader h-14 (mobile) */
  --header-height: 3.5rem;   /* 56px */
}
@media (min-width: 640px) {
  :root { --header-height: 4rem; } /* 64px — matches sm:h-16 */
}
```

`**tailwind.config.ts**` — expose as a token in `extend`:

```ts
height:  { header: "var(--header-height)" },
spacing: { header: "var(--header-height)" },
```

### B. Wire the token through the layout chain

- `**src/components/AppHeader.tsx**` (line 150): replace `h-14 sm:h-16` on the inner row with `h-header` so the bar's actual height stays bound to the variable.
- `**src/pages/Index.tsx**` (line 210): replace `pt-16` with `pt-header`.
- `**src/components/BookFlipContainer.tsx**` (line 63): change height from `100dvh` to `calc(100dvh - var(--header-height))`.
- `**src/components/Hero.tsx**`: change `style={{ height: "100dvh" }}` to `height: "100%"` so it fills the constrained container instead of forcing its own viewport unit.
- `**src/components/Manifesto.tsx**`: same fix — `height: "100%"`. This also resolves the close-icon-below-fold issue.

### C. Free `PageFlipIndicator` from the 3D stacking context

`**src/components/PageFlipIndicator.tsx**`:

- Wrap the returned JSX in `createPortal(..., document.body)` so the button escapes both the `overflow: hidden` and the `transform`-based containing block on the Hero card.
- Remove the inner `<div className="absolute inset-0 overflow-hidden">` wrapper so the hover curl expansion (`group-hover:w-14 group-hover:h-14`) renders without clipping.
- Drop the `max(2rem, env(...))` offsets — use `env(safe-area-inset-bottom, 0px)` / `env(safe-area-inset-right, 0px)` only, so the indicator sits flush with the viewport corner. (User explicitly wants it flush.)

### D. Mouse-reactive radial spotlight (replaces starburst SVG)

**New file: `src/components/MouseGlow.tsx**` — implementation per uploaded spec, with these adaptations:

- All physics constants live in a single `GLOW_CONFIG` object (lerpFactor, radiusPx, opacities, fades). Edit one place to retune the entire effect.
- Color is read at runtime from `--gold` (defined in primitives.css as the HSL triplet `42 42% 59%`). The reader wraps it in `hsl(...)` and uses `color-mix(in srgb, <color> X%, transparent)` for stops, so theme changes propagate without rebuild.
- Position uses `requestAnimationFrame` lerp toward the latest `mousemove` target → smooth physically-damped trail rather than a hard-following dot.
- A `MutationObserver` on `<html>` re-resolves the color when the theme class/data attribute changes.
- Off-screen initial position so nothing is visible on load until the first `mousemove`.
- `aria-hidden`, `pointer-events-none`, no autonomous animation → safe under `prefers-reduced-motion`.
- Mounts only inside the Hero section (not document-wide), so it does not interfere with form pages.

`**src/components/Hero.tsx**` — replace the static SVG `<div>` with `<MouseGlow />`. Keep `relative overflow-hidden` on the section so the glow is clipped to the hero region.

### E. Trust Indicators — proper responsive layout

`**src/components/Hero.tsx**` — rewrite the trust indicators block:

- Drop all `xs:` breakpoints; use only Tailwind's standard `sm` / `lg` scale.
- Mobile (<640px): `flex-col`, `gap-3`, dot + label per row.
- Tablet (≥640px): `flex-row`, `gap-6`.
- Desktop (≥1024px): `flex-row`, `gap-10`.
- Font: `text-xs` mobile (12px, the project minimum) → `sm:text-sm` (14px) on tablet/desktop. This raises legibility from the current 10px.
- Add `flex-shrink-0` on the dot so it never collapses when the label wraps.

Apply the same xs-breakpoint cleanup (and `text-xs` minimum) to the Hero CTA, tagline, and description for visual consistency, but only where they currently use `text-[10px]` or `xs:` classes — no copy or color changes.

---

## Files changed


| File                                   | Change                                                                                                                                  |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `src/tokens/primitives.css`            | Add `--header-height` variable (responsive).                                                                                            |
| `tailwind.config.ts`                   | Expose `h-header` / `pt-header` tokens.                                                                                                 |
| `src/components/AppHeader.tsx`         | Use `h-header` instead of `h-14 sm:h-16`.                                                                                               |
| `src/pages/Index.tsx`                  | Use `pt-header` instead of `pt-16`.                                                                                                     |
| `src/components/BookFlipContainer.tsx` | Height = `calc(100dvh - var(--header-height))`.                                                                                         |
| `src/components/Hero.tsx`              | `height: 100%`; replace SVG starburst with `<MouseGlow />`; rebuild Trust Indicators with sm/lg breakpoints and `text-xs`/`sm:text-sm`. |
| `src/components/Manifesto.tsx`         | `height: 100%` so close icon stays in view.                                                                                             |
| `src/components/PageFlipIndicator.tsx` | Portal to `document.body`; remove inner `overflow-hidden`; flush corner offsets.                                                        |
| `src/components/MouseGlow.tsx`         | New — rAF lerp radial gradient driven by `--gold`.                                                                                      |


No changes to i18n bundles, edge functions, schema, or other pages.

---

## Verification checklist

- Hero loads with no scroll required at 1010×803, 1280×720, 375×812.
- `PageFlipIndicator` hover curl expands fully (no clipping) at all viewports.
- Manifesto close icon visible without scrolling on the same viewports.
- Mouse moving across the Hero produces a soft gold spotlight that trails the cursor; outside the Hero (e.g. on input form) no glow is rendered.
- Trust indicators: stack vertically <640px, row at ≥640px, larger gaps at ≥1024px; minimum 12px font.
- Changing `--header-height` to `5rem` in devtools simultaneously resizes the header, layout offset, and book container with no other edits.

## Review

The plan is well-structured and technically sound. A few targeted additions:

**One genuine bug: responsive header variable needs a specificity note.** The `@media` block overriding `--header-height` will work, but only if `AppHeader.tsx` actually uses `h-header` at the same breakpoint boundaries. If `AppHeader` uses `h-14 sm:h-16` via Tailwind's responsive prefix and you change it to `h-header`, verify that Tailwind's `sm:` breakpoint (640px) exactly matches your `@media (min-width: 640px)` in `primitives.css`. They do match by default, but if `tailwind.config.ts` has a custom `screens` override this will silently desync. Worth one grep before implementing.

*`BookFlipContainer` still has `overflow: hidden` — needs explicit decision.** The plan removes `overflow-hidden` from `PageFlipIndicator`'s inner wrapper but doesn't say whether `overflow: hidden` on `BookFlipContainer`'s root div is kept or removed. It must be kept for the 3D flip to not bleed outside the container region, and it's safe now that the indicator is portalled out. The plan should state this explicitly to avoid an implementer removing it.

*`color-mix` browser support should be gated.** `color-mix(in srgb, ...)` requires Chrome 111+, Firefox 113+, Safari 16.2+. If the project has any analytics suggesting older browser usage, add a `@supports` fallback or `CSS.supports('color', 'color-mix(in srgb, red 50%, blue)')` guard in `MouseGlow.tsx`. The plan mentions this only in a parenthetical in the solution doc but not in the implementation plan itself — it should be a checklist item.

**Verification checklist is missing one critical case.** Add: "On a touch device (or Chrome DevTools mobile emulation), the Hero renders with no glow visible and no layout shift — `mousemove` never fires on touch, so `MouseGlow` should be visually inert." This validates the touch-device no-op behaviour the spec claims but doesn't verify.

**Minor: `Index.tsx` hero exemption is not in the plan.** The solution doc correctly notes that `pt-header` should only apply when `appState !== "hero"` (since the header overlays the hero intentionally). The plan says "replace `pt-16` with `pt-header`" without this condition — an implementer following only the plan would add the padding during the hero state, partially reintroducing the viewport mismatch. Add the condition explicitly.

Everything else — the CSS variable architecture, portal approach, rAF lerp design, and breakpoint cleanup — is correct as written.