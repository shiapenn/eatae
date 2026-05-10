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
     info: { DEFAULT: "hsl(var(--info))" }
   }
   ```
4. Use in components: `bg-info text-info-foreground`.

## Relationship to System B (`src/data/design-tokens/`)

That folder is the **cultural palette data layer** — palette records used
by the PDF renderer and the festival theme bridge (`useEventTheme`). It
does not feed `index.css`. See `src/data/design-tokens/README.md`.

## Known exceptions

- **Display headlines** (`text-3xl sm:text-4xl md:text-5xl` chains in `Hero.tsx`,
  `Manifesto.tsx`, `Pricing.tsx`, `Support.tsx`, etc.) intentionally use the raw
  responsive scale rather than the single `text-display` token. The display
  token (3rem fixed) does not capture the responsive growth these hero headings
  require. Migrate only when a heading is truly a single-step display.
- **Button default size** (`h-10`, 40px) is below WCAG 2.5.5's 44px guideline.
  In mobile-primary flows (form submissions, primary CTAs, nav triggers) use
  `size="lg"` (`h-11` / 44px). Keep the default for desktop-dense surfaces.
