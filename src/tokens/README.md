# Design Token System (System A)

This folder holds the **primitive layer** — the single source of truth for
every raw value used by the UI's CSS variable system.

## Three-tier contract

```
primitives.css        → semantic (index.css)        → component (Tailwind / cn)
─────────────────       ──────────────────────       ─────────────────────────
--brand-gold-500    →  --primary, --gold, --ring  →  bg-primary, text-gold
--brand-amber-500   →  --warning                  →  bg-warning, text-warning
--space-4           →  (Tailwind theme: spacing.4) →  p-4, mt-4
```

## Rules

1. **Raw values live here.** No other file may declare a raw HSL triplet,
   spacing step, easing curve, shadow, or z-index literal.
2. **`index.css` is the aliasing layer.** Every entry in `:root` / `.dark`
   must be `var(--brand-*)` / `var(--space-*)` / etc.
3. **Components consume Tailwind utilities** (`bg-primary`, `text-warning`,
   `shadow-md`). They do not reach into CSS variables directly except via
   the `bg-[hsl(var(--token)/<alpha>)]` arbitrary-value escape hatch when
   an opacity modifier needs a non-Tailwind alpha step.

## Adding a new color

1. Add the primitive:
   ```css
   /* primitives.css */
   --brand-teal-500: 175 70% 41%;
   ```
2. Alias it semantically:
   ```css
   /* index.css */
   --info: var(--brand-teal-500);
   ```
3. Expose it in `tailwind.config.ts`:
   ```ts
   colors: {
     info: {
       DEFAULT: "hsl(var(--info))";
     }
   }
   ```
4. Use in components: `bg-info text-info-foreground`.

## Relationship to System B (`src/data/design-tokens/`)

That folder is the **cultural palette data layer** — palette records used
by the PDF renderer and the festival theme bridge (`useEventTheme`). It
does not feed `index.css`. See `src/data/design-tokens/README.md`.

## Contrast constraints

### `text-primary` / `text-gold` / `text-accent`

These text utilities resolve the dedicated `--gold-text` shade (light: 42 42% 30%; dark: 42 42% 72%). Brand fill/border gold is unchanged at 42 42% 59%. The old 2.23:1 text/page pairing is replaced by a measured 5.70:1 pairing. SVG decorations explicitly retain brand gold; focus rings use the accessible ring shade.

**Permitted uses:**

- Large text (≥24px regular or ≥18.66px bold) must pass 3:1; the old 2.23:1 gold did not.
- Decorative / non-informational elements (icons, dividers, bullet glyphs,
  accent rules) where the color is not the sole information channel.
- On sufficiently dark surfaces (`bg-charcoal`, dark mode) where the
  contrast inverts favorably.

**Prohibited uses:**

- Body copy or interactive text labels (links, buttons) on `--background`,
  `--card`, `--popover`, or `--muted` light surfaces.
- Any text whose meaning is not also conveyed via icon, position, or label.

When in doubt, use `text-foreground` (charcoal) for the text and apply
gold as a `border-`, `ring-`, or `bg-gold/10` tint instead. See the
contrast remediation in `AuthModal.tsx` for
the canonical pattern (`text-foreground` link with optional gold accent).

Computed `uiTokenGuard` tests cover actual light/dark declarations, normal body/muted/caption/link/state/button pairs, literals and inline stacking/font sizes. Rendered browser checks additionally catch inherited/composited colors; disabled Button/Input/Label text uses caption on muted, never whole-label opacity. Explicit on-fill foreground mappings prevent Tailwind's extended textColor object from dropping nested state colors.

## Z-index scale invariant

The `--z-*` scale in `primitives.css` enforces a strict layer ordering:

```
raised(10) < sticky(150) < dropdown(300) < overlay(400) < modal(500) < toast(600) < tooltip(700)
```

Dropdowns must render above sticky headers; modals/overlays above both;
tooltips on top of everything. Never use raw `z-10`/`z-50`/`z-[N]`
literals — always reference the named token.

## Known exceptions

- **Display headlines** (`text-3xl sm:text-4xl md:text-5xl` chains in `Hero.tsx`,
  `Manifesto.tsx`, `Pricing.tsx`, `Support.tsx`, etc.) intentionally use the raw
  responsive scale rather than the single `text-display` token. The display
  token (3rem fixed) does not capture the responsive growth these hero headings
  require. Migrate only when a heading is truly a single-step display.
- **Button default size** (`h-10`, 40px) is below WCAG 2.5.5's 44px guideline.
  In mobile-primary flows (form submissions, primary CTAs, nav triggers) use
  `size="lg"` (`h-11` / 44px). Keep the default for desktop-dense surfaces.

---

## Allow-listed arbitrary values (not technical debt)

The following Tailwind arbitrary-value escapes (`*-[…]`) are intentional and
should NOT be flagged by future Vibe-Audit passes. They express constraints
the design scale cannot model:

- **Viewport-relative**: `w-[95vw]`, `h-[90vh]`, `max-h-[60vh|85vh|90vh]`,
  `max-h-[200px]` (Select dropdown viewport cap).
- **Calc expressions**: `h-[calc(85vh-220px)]`, `max-h-[calc(90vh-140px)]`,
  `max-h-[calc(90vh-320px)]`, `w-[calc(100vw-2rem)]`,
  `max-w-[calc(100%-1.75rem)]`.
- **Radix/dialog content widths**: `sm:max-w-[800px]` (LegalModal),
  `w-[140px|180px|200px]` (table-filter Selects — content-fit, not on the
  4px scale).
- **Cross-card alignment pins**: `h-[88px]` in `PricingCard.tsx`
  (price block height alignment across cards).
- **`src/components/ui/*`**: all Radix/shadcn primitive pixel literals.
- **`src/lib/pdf/*` and `src/tokens/pdf-primitives.ts`**: PDF rasterization
  layer is documented as a standalone primitive system (literal hex required
  by html2canvas/jsPDF).

Any _new_ arbitrary-value escape outside these categories is debt and must
be tokenized before merge.
