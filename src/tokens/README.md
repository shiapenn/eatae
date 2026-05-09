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
