# UI consolidation 2026-11: repair status

Note: the earlier diagnostic body of this file was never saved in the repository; this file
records the C-01 to C-11 repair status and the census after the repair (2 Nov 2026).
Standards now live in `docs/standards/ui.md`.

## Status

| ID   | Area      | Finding                                                                      | Status | Evidence                                                                                                   |
| ---- | --------- | ---------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------- |
| C-01 | Buttons   | Details (MenuLibrary) used `minimal` (light border, gold hover border)       | Closed | now `outline`; `controlConsistency.test.ts`; computed border rgb(145, 133, 120) at rest/hover/focus/active |
| C-02 | Buttons   | Set password (AccountSettings) had `border-stone/20 hover:border-gold`       | Closed | overrides removed; same measurement                                                                        |
| C-03 | Buttons   | Nav Create (AppHeader) had `border-stone/20 hover:border-gold`               | Closed | stays outline (secondary); same measurement                                                                |
| C-04 | Skeletons | Menu detail reused boxed account skeleton                                    | Closed | `MenuDetailSkeleton` from `MENU_VIEW`; CLS 0.00032 (1440) / 0.00085 (375); audit baseline 0.342            |
| C-05 | Skeletons | Library skeleton did not match the library grid                              | Closed | `MenuGridSkeleton` from `LIBRARY`; CLS 0.00004 (1440) / 0.00024 (375)                                      |
| C-06 | Skeletons | Six admin pages showed raw spinners                                          | Closed | `AdminToolkitSkeleton`, `AdminTableSkeleton`; parity test                                                  |
| C-07 | Buttons   | `minimal` variant (3 uses)                                                   | Closed | migrated to `outline`; variant deleted                                                                     |
| C-08 | Dead code | `gold`, `elegant` variants; legacy toast/toaster/use-toast                   | Closed | deleted; `toastRoot.test.tsx` asserts files absent                                                         |
| C-09 | Motion    | `transition-all duration-300` base, 17 arbitrary durations, breathing border | Closed | `transition-control duration-fast`; 0 numeric durations; reduced-motion block                              |
| C-10 | Headings  | Nested h1 inside the failed-state notice title (CheckoutReturn)              | Closed | notice title is plain text; one visually hidden h1 for that state                                          |
| C-11 | Copy      | Title-case labels, "Sign in"/"Log In"                                        | Closed | 52 EN + 12 admin labels; `buttonLabelCase.test.ts`; Chinese unchanged                                      |

Deferred: saved upgrade-pop-up copy stored in live settings keeps its own casing until edited
(settings changes were out of scope). `sidebar:state` admin-only component unchanged.

## Census after

- Button variants (call sites): hero 40, outline 63, ghost 34, destructive 8, iconAction 4,
  link 3, secondary 2, navLink 2, linkMuted 2, implicit default 46; gold/elegant/minimal 0.
- Interactive borders: `border-input` only. `hover:border-*` 0. `border-stone/*` remaining 32
  (stone/10 20, /15 1, /20 11), all decoration (cards, dividers, badges, dropdown surface,
  read-only email box).
- Border sweep: 28 `border-stone/20` before → 17 interactive fixed (inputs, selects, date
  trigger, Google button, Set password, nav Create), 11 decoration kept. `hover:border-*`:
  22 occurrences in 17 files → 0 (interactive fixed; card hovers changed to shadow/none).
- Durations: fast 20, base 15, slow 9, book-flip 6; numeric 0. `transition-all` 0.
- Raw `<button>`: 11 chip/tile call sites moved to `chipVariants`/`optionTileVariants`;
  29 left as is (password show/hide, location suggestions, dialog closers, legal inline
  links, paywall plan tiles, sidebar rail, page-flip corner) because they are
  icon/inline/list-item controls without a chip look.

## Skeleton map after

| Page/panel                                     | Skeleton                                                                     | Matches |
| ---------------------------------------------- | ---------------------------------------------------------------------------- | ------- |
| /menu (library)                                | MenuGridSkeleton                                                             | yes     |
| /menu/:id (owner + shared view)                | MenuDetailSkeleton                                                           | yes     |
| Billing, Settings, Purchased Menus             | PageSkeleton (boxed cards, final order)                                      | yes     |
| Admin toolkits (6)                             | AdminToolkitSkeleton / AdminTableSkeleton                                    | yes     |
| Pricing                                        | none: plan cards render immediately; only button state waits on subscription |
| Checkout return                                | none: status card with spinner is the loaded layout (verification step)      |
| Recipe modal                                   | none: content is passed in; no fetch on open                                 |
| Export dialog                                  | none: templates are local; spinner only inside the export button             |
| Lists inside cards (refund history, purchases) | covered by their page skeleton slot                                          |
