# Cultural Palette Data Layer (System B)

This directory is a **data layer**, not a CSS token layer.

It holds palette records, symbol metadata, and seasonal mood definitions
that drive:

1. The PDF renderer (`src/lib/pdf/`) — which composes inline SVG / HTML
   styles from these palette HSL strings.
2. The festival theme bridge (`useEventTheme` in `src/hooks/`) — which
   writes selected palette fields onto a scoped element's CSS custom
   properties to override `--primary`, `--background`, etc. for that
   subtree only.

## What this folder is **not**

- It is **not** consumed by `src/index.css`.
- It is **not** the source of truth for the UI's brand color. That lives
  in `src/tokens/primitives.css` (System A).
- It does **not** export `cssClass` strings. The `texture-*`, `pattern-*`,
  and `border-*` class names that previously appeared here were never
  defined in any stylesheet; the field has been removed. Decorative
  surfaces are rendered via `src/lib/pdf/visualSvg.ts` using the token
  `id` directly.

## Modification guide

- **Add a festival/solar-term palette**: add an entry to `colors.ts`.
- **Bridge to the React UI**: use the `useEventTheme(eventId)` hook; do
  not write inline styles on individual components.
- **PDF colors**: consumed by `src/lib/pdf/colorUtils.ts`; treat HSL
  strings here as immutable contract data.
