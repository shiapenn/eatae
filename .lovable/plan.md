## Issues & Solutions

### 1. Manifesto close icon missing

**Cause:** In `src/components/Manifesto.tsx`, the `<X>` close button lives **inside** `<article>`, which uses `flex-shrink` + sits inside an `overflow-hidden` parent. At the current viewport, the manifesto's 7 paragraphs fill all available height, and the button gets clipped by the container's `overflow-hidden`.

**Fix:** Restructure `Manifesto.tsx` so the wrapper is a **vertical 3-row flex** (spacer / scrollable article / close button) where the article scrolls if needed but the close button is always reserved/visible at the bottom:

- Outer `div`: `h-full w-full flex flex-col items-center justify-between px-4 py-4 sm:py-8 bg-background` (remove `overflow-hidden` here; let the article handle it).
- `<article>`: `flex-1 min-h-0 overflow-y-auto w-full max-w-2xl text-center flex flex-col items-center justify-center`.
- Close `<button>`: pulled **out of `<article>`** as a sibling so it never participates in the article's overflow. `shrink-0 mt-4 sm:mt-6`.

This guarantees the close button sits flush within the visible viewport regardless of paragraph height.

---

### 2. HeroAuraBackground → global, bottom-most, decoupled background

**Goal:** Apply the cursor-following aura to the **whole platform** as the absolute bottom layer (behind every page/route), without re-rendering or interfering with clicks. Keep it self-contained so future style changes touch only this one file.

**Plan:**

1. **Rename + relocate** `src/components/HeroAuraBackground.tsx` → `src/components/effects/AppAuraBackground.tsx`. New folder `src/components/effects/` will become the home for ambient/decorative effects (clean decoupling — Vibe-Audit "Scattered Style" pass).
2. **Make it a true global background**:
   - Mount it once at the **top of `<App>`** in `src/App.tsx`, immediately inside the outermost wrapper, **before** `<BrowserRouter>` content visually.
   - Use `position: fixed; inset: 0; z-index: -1; pointer-events: none;` so it sits beneath every element, captures no clicks, and never causes layout shift. This eliminates the current bug where the aura sits inside the hero and obscures the buttons (it currently uses `absolute inset-0` inside the hero with default stacking).
   - Pointer tracking: switch from `parentElement.addEventListener` to `window.addEventListener('pointermove', …, { passive: true })` since the layer is fixed to the viewport. CSS variables remain on the element itself, still rAF-throttled, still honors `prefers-reduced-motion`.
3. **Remove** the local `<HeroAuraBackground />` mount from `src/components/Hero.tsx`.
4. **Self-containment contract** (documented at top of file via a "## Modification Guide" comment block per project standards):
   - All visual tokens (`--gold`, `--primary`, alpha values, gradient stops) declared at top of file as local constants → future style tweaks only touch this file.
   - No props, no context, no sibling coupling.
   - Component is tree-shakeable; replacing it (e.g. with a Three.js shader later) requires only swapping the import in `App.tsx`.
5. Because the layer is `z: -1` and the app's `<main>` uses `bg-background` (opaque ivory), pages that need the aura visible should not paint an opaque background. `Index.tsx` currently sets `bg-background` on `<main>`. To preserve the aura's global visibility while not breaking other pages, change `<main>` in `Index.tsx` from `bg-background` to `bg-transparent` (the body already has `bg-background` from `index.css`). Other route pages keep their current backgrounds — the aura simply sits behind their opaque surface, which is the intended "bottom-most" semantic.

   Hero/Manifesto continue to render over the aura because their parents (`BookFlipContainer`, `Hero` `<section>`) do not paint solid backgrounds.

---

### 3. Hardcoded values audit & remediation

Scan results (whole `src/`, excluding `pdf/`, `legal/content/`, generated, and tests):

**A. Hardcoded font sizes (`text-[Npx]`)**

| File | Line | Current | Replacement |
|---|---|---|---|
| `src/components/ExportPdfDialog.tsx` | 284 | `text-[10px]` | `text-xs` |
| `src/components/admin/AdminExportDialog.tsx` | 180, 188 | `text-[10px]` | `text-xs` |
| `src/components/pricing/ChangePlanModal.tsx` | 196, 208, 226 | `text-[10px] sm:text-xs` | `text-xs sm:text-sm` |
| `src/components/pricing/PlanCard.tsx` | 43 | `text-[10px] sm:text-xs` | `text-xs sm:text-sm` |
| `src/pages/MenuLibrary.tsx` | 283 | `text-[10px] sm:text-xs` | `text-xs sm:text-sm` |
| `src/components/ui/calendar.tsx` | 29 | `text-[0.8rem]` | `text-xs` |

Tailwind config already maps `text-xs` → `var(--font-size-xs)` (0.75rem / 12px) per `tokens/primitives.css` — fully token-driven.

**B. Hardcoded spacing literals (`*-[Npx]`, `*-[Nrem]`)**

These are mostly **legitimate edge cases** (Radix/shadcn UI primitives requiring exact pixel positioning) and will be **left as-is**:
- `src/components/ui/*` (alert-dialog, dialog, navigation-menu, scroll-area, sidebar, separator, drawer, command, menubar) — Radix-aligned positioning that semantic tokens cannot express.
- `max-w-[180px|200px]`, `min-w-[120px|200px]`, `max-h-[80px|85vh|90vh]`, `w-[calc(...)]` in admin/legal/menu pages — viewport- or content-relative constraints with no token equivalent.

**Will fix:**
- `src/components/PageFlipIndicator.tsx:53` — `bottom-[6px] right-[6px]` → `bottom-1.5 right-1.5` (Tailwind spacing scale = 4px base, exact match).
- `src/components/MenuOutput.tsx:88` — `tracking-[0.2em] sm:tracking-[0.3em]` → add two tokens to Tailwind theme (`tracking.eatae-tight: 0.2em`, `tracking.eatae-wide: 0.3em`) and consume as `tracking-eatae-tight sm:tracking-eatae-wide`.
- `src/components/Manifesto.tsx:24` — inline `style={{ letterSpacing: "-0.02em" }}` → use existing `tracking-tight` utility (already mapped) or add `tracking.eatae-display`.

**C. Hardcoded colors**

Scan found **zero** raw hex / rgb in app code outside the explicitly allow-listed PDF primitive layer (`src/tokens/pdf-primitives.ts`, which is intentional — PDF rasterization needs literal hex and is documented as standalone). No remediation needed here. The ESLint guard against raw palette literals (per memory) is holding.

**D. Inline style props with raw values**

- `src/components/Manifesto.tsx:24` — covered above.
- `src/components/BookFlipContainer.tsx` — `perspective: "2000px"`, `transformOrigin`, `transition: "transform 0.7s cubic-bezier(...)"`. Add to `tokens/primitives.css`:
  - `--perspective-book: 2000px;`
  - `--ease-book-flip: cubic-bezier(0.22, 0.61, 0.36, 1);`
  - `--duration-book-flip: 700ms;`
  Then reference via `style={{ perspective: 'var(--perspective-book)' }}` and `transition: 'transform var(--duration-book-flip) var(--ease-book-flip)'`. Keeps the "Heavy Computation / Visual Rendering" separation per project standards.

---

## Files Touched

**New / moved:**
- `src/components/effects/AppAuraBackground.tsx` (renamed from `HeroAuraBackground.tsx`, with global mount semantics + Modification Guide block)

**Edited:**
- `src/App.tsx` — mount `<AppAuraBackground />` once at root
- `src/components/Hero.tsx` — remove local aura import/mount
- `src/components/Manifesto.tsx` — restructure flex layout, lift close button out of `<article>`, replace inline `letterSpacing`
- `src/pages/Index.tsx` — `bg-background` → `bg-transparent` on `<main>`
- `src/components/BookFlipContainer.tsx` — switch inline 3D values to CSS variables
- `src/components/PageFlipIndicator.tsx` — `bottom-[6px]` → `bottom-1.5`
- `src/components/MenuOutput.tsx` — tracking utility tokens
- `src/components/ExportPdfDialog.tsx` — `text-[10px]` → `text-xs`
- `src/components/admin/AdminExportDialog.tsx` — `text-[10px]` → `text-xs`
- `src/components/pricing/ChangePlanModal.tsx` — `text-[10px] sm:text-xs` → `text-xs sm:text-sm`
- `src/components/pricing/PlanCard.tsx` — same
- `src/pages/MenuLibrary.tsx` — same
- `src/components/ui/calendar.tsx` — `text-[0.8rem]` → `text-xs`
- `src/tokens/primitives.css` — add `--perspective-book`, `--ease-book-flip`, `--duration-book-flip`
- `tailwind.config.ts` — extend `letterSpacing` with `eatae-tight` / `eatae-wide`

**Not touched (intentionally):**
- `src/components/ui/*` Radix-pixel literals (semantic tokens cannot express these)
- `src/tokens/pdf-primitives.ts` (PDF rasterization layer — documented standalone)
- All `max-w-[Npx]` / `max-h-[Nvh]` viewport-relative constraints
- Old `HeroAuraBackground.tsx` will be deleted after rename

## Out of scope

- No business logic, no i18n keys, no auth/data changes.
- No visual redesign of the aura itself (decoupled file is now ready for future style iteration as requested).