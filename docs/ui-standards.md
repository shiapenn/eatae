# UI standards: buttons, borders, motion, skeletons, labels

Guarded by `controlConsistency.test.ts`, `skeletonLayoutParity.test.tsx`,
`buttonLabelCase.test.ts` and `uiTokenGuard.test.ts`.

## Buttons (`src/components/ui/button.tsx`)

| Role        | Variant                                               | Border                                     | Hover                 |
| ----------- | ----------------------------------------------------- | ------------------------------------------ | --------------------- |
| Primary     | `hero` (or `default`, identical)                      | none                                       | fill `hero/90` + lift |
| Secondary   | `outline`                                             | `border-input` (light: rgb(145, 133, 120)) | fill `accent` only    |
| Tertiary    | `ghost`, `link`, `linkMuted`, `navLink`, `iconAction` | none                                       | fill or underline     |
| Destructive | `destructive`                                         | none                                       | fill `destructive/90` |

- The outline border never changes on hover, focus or active. No `hover:/focus:/active:border-*`
  and no `border-stone/*` on any interactive element (buttons, inputs, selects, chips, tiles).
- `gold`, `elegant` and `minimal` variants are retired. Gold is for icons, borders and accents.
- Nav "Create" is a secondary (outline) button, not a primary action.
- Chips/toggles use `chipVariants`; option tiles use `optionTileVariants` (`src/components/ui/chip.ts`).

## Borders

- Interactive: `border-input` only (≥3:1 against background and card, light and dark).
- Decoration (cards, dividers, badges): `border-border` or `border-stone/10|15|20`.

## Motion (`src/tokens/primitives.css`, Tailwind `duration-*`, `ease-*`, `transition-control`)

- Tokens: `fast` 150ms (controls), `base` 300ms (panels, progress), `slow` 600ms (page tint,
  entrances), `book-flip` 700ms (page flip only). Easing: `standard` for controls,
  `decelerate` for entrances.
- Controls use `transition-control` = background-color, color, opacity, transform. Never
  `transition-all`, never border-color or box-shadow transitions on controls.
- No looping or attention animation on any button ("breathing" removed).
- Reduced motion: `motion-reduce:transition-none` on controls; pulse, pulse-soft, shimmer,
  fade and accordion animations stop; spinners slow to 2s. The input caret is exempt.

## Skeletons

- Primitives: `Skeleton`, `SkeletonLine`, `SkeletonHeading`, `SkeletonButton`, `SkeletonAvatar`,
  `SkeletonCard` (`src/components/ui/skeleton.tsx`).
- Rule: a page's skeleton is built from the same layout constants as the loaded page
  (`src/components/layout/pageLayouts.ts`): container, grid columns, heading alignment.
  Menu detail is unboxed (no account-style cards). Parity test fails when either side drifts.

## Button labels (English)

- Sentence case: "Create account", "View menu", "Choose a plan", "Save changes", "Set password".
- Capitals only for proper nouns/acronyms: PDF, Menu Pass, Home Chef, Pro Host, Eatae, Stripe, Google.
- "Log in" everywhere; never "Sign in" or "Log In".
- Page titles (h1), nav links, card titles and all Chinese text are not affected.

## Headings

- Exactly one h1 per rendered page state; never place a heading element inside a notice title.
