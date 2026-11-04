# Eatae UI audit — November 2026

## Provenance

The earlier audit was reported in chat but its requested document was not saved. This document restores F-01–F-09 from that report and records fresh reproducible measurements; earlier estimated coverage and rendering claims are not acceptance evidence.

| Finding | Subject                                | Status            | Evidence                       |
| ------- | -------------------------------------- | ----------------- | ------------------------------ |
| F-01    | Language switcher target/focus         | Open              | Phase 2                        |
| F-02    | Shared accessible outline Receipt      | Open              | Phase 2                        |
| F-03    | Chinese equipment parity               | Open              | Phase 3                        |
| F-04    | Black dialog primaries                 | Open              | Phase 2                        |
| F-05    | Named z-index tokens                   | Open              | Phase 1                        |
| F-06    | One toast system                       | Open              | Phase 2                        |
| F-07    | Standard small-text size               | Open              | Phase 1                        |
| F-08    | Unified RecipeModal/RecipeTeaser frame | Deferred by owner | No frame refactor in this task |
| F-09    | Mobile menu target                     | Open              | Phase 2                        |

## Phase 0 baseline

- Unit suite: exit 0, **884 passed, 7 skipped**, 74 passed files and one opt-in skipped file.
- DB suite: **exit 0, 228 checks** on disposable localhost PostgreSQL after explicitly supplying the local-only connection (initial missing URL and inherited SSL requirement resolved without hosted access).
- Source scope: all `src/components/**/*.tsx` and `src/pages/**/*.tsx` (not test fixtures or PDF renderer).
- Original scan: **431 arbitrary-class occurrences**, **5 raw z-index occurrences**, **2 arbitrary font sizes**, **146 gold/primary text-class occurrences**, **0 raw hex/RGB**. Arbitrary selector syntax is counted separately from arbitrary visual values in the detailed inventory.
- Exact file/line/class inventory is appended below before any application changes.

## Acceptance

Phase 1 core guard: 90/90 passed; light and dark text pairs measured from actual CSS. No deployment/publication or hosted-data/settings changes have occurred.

## Exact pre-change styling inventory

### arbitrary: 431 occurrences

| File                                              | Line | Class                                                          |
| ------------------------------------------------- | ---- | -------------------------------------------------------------- |
| `src/components/BuildStamp.tsx`                   | 15   | `z-[10000]`                                                    |
| `src/components/ExportPdfDialog.tsx`              | 309  | `w-[95vw]`                                                     |
| `src/components/ExportPdfDialog.tsx`              | 309  | `h-[90vh]`                                                     |
| `src/components/ExportPdfDialog.tsx`              | 309  | `md:h-[85vh]`                                                  |
| `src/components/ExportPdfDialog.tsx`              | 366  | `h-[calc(85vh-220px)]`                                         |
| `src/components/InputForm.tsx`                    | 358  | `min-w-[3.5rem]`                                               |
| `src/components/InputForm.tsx`                    | 378  | `pl-[3.75rem]`                                                 |
| `src/components/LocationInput.tsx`                | 164  | `w-[calc(100vw-2rem)]`                                         |
| `src/components/RecipeModal.tsx`                  | 28   | `max-h-[90vh]`                                                 |
| `src/components/RecipeModal.tsx`                  | 28   | `supports-[height:100dvh]`                                     |
| `src/components/RecipeModal.tsx`                  | 28   | `:max-h-[90dvh]`                                               |
| `src/components/RecipeModal.tsx`                  | 138  | `pb-[max(1rem,env(safe-area-inset-bottom))]`                   |
| `src/components/RecipeTeaser.tsx`                 | 47   | `max-h-[90vh]`                                                 |
| `src/components/RecipeTeaser.tsx`                 | 47   | `supports-[height:100dvh]`                                     |
| `src/components/RecipeTeaser.tsx`                 | 47   | `:max-h-[90dvh]`                                               |
| `src/components/RecipeTeaser.tsx`                 | 131  | `blur-[2px]`                                                   |
| `src/components/RecipeTeaser.tsx`                 | 154  | `pb-[max(1rem,env(safe-area-inset-bottom))]`                   |
| `src/components/ShareMenuPopover.tsx`             | 151  | `max-w-[calc(100vw-2rem)]`                                     |
| `src/components/account/AvatarCropDialog.tsx`     | 118  | `max-h-[60vh]`                                                 |
| `src/components/account/AvatarCropDialog.tsx`     | 125  | `max-h-[60vh]`                                                 |
| `src/components/account/DeleteFeedbackDialog.tsx` | 119  | `max-w-[calc(100%-1.75rem)]`                                   |
| `src/components/admin/AdminExportDialog.tsx`      | 93   | `max-h-[85vh]`                                                 |
| `src/components/legal/AgeVerificationGate.tsx`    | 110  | `max-h-[200px]`                                                |
| `src/components/legal/LegalModal.tsx`             | 21   | `sm:max-w-[800px]`                                             |
| `src/components/legal/LegalModal.tsx`             | 21   | `max-h-[90vh]`                                                 |
| `src/components/legal/LegalModal.tsx`             | 31   | `max-h-[60vh]`                                                 |
| `src/components/pricing/ChangePlanModal.tsx`      | 170  | `w-[95vw]`                                                     |
| `src/components/pricing/PaywallModal.tsx`         | 259  | `max-h-[90vh]`                                                 |
| `src/components/pricing/PricingCard.tsx`          | 177  | `hover:scale-[1.02]`                                           |
| `src/components/pricing/PricingCard.tsx`          | 212  | `h-[88px]`                                                     |
| `src/components/pricing/PricingSection.tsx`       | 204  | `data-[state=checked]`                                         |
| `src/components/pricing/UpgradeModal.tsx`         | 40   | `max-h-[90vh]`                                                 |
| `src/components/ui/accordion.tsx`                 | 43   | `data-[state=closed]`                                          |
| `src/components/ui/accordion.tsx`                 | 43   | `data-[state=open]`                                            |
| `src/components/ui/alert-dialog.tsx`              | 19   | `data-[state=open]`                                            |
| `src/components/ui/alert-dialog.tsx`              | 19   | `data-[state=closed]`                                          |
| `src/components/ui/alert-dialog.tsx`              | 19   | `data-[state=closed]`                                          |
| `src/components/ui/alert-dialog.tsx`              | 19   | `data-[state=open]`                                            |
| `src/components/ui/alert-dialog.tsx`              | 37   | `left-[50%]`                                                   |
| `src/components/ui/alert-dialog.tsx`              | 37   | `top-[50%]`                                                    |
| `src/components/ui/alert-dialog.tsx`              | 37   | `translate-x-[-50%]`                                           |
| `src/components/ui/alert-dialog.tsx`              | 37   | `translate-y-[-50%]`                                           |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=open]`                                            |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=closed]`                                          |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=closed]`                                          |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=open]`                                            |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=closed]`                                          |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=open]`                                            |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=closed]`                                          |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=closed]`                                          |
| `src/components/ui/alert-dialog.tsx`              | 37   | `:slide-out-to-top-[48%]`                                      |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=open]`                                            |
| `src/components/ui/alert-dialog.tsx`              | 37   | `data-[state=open]`                                            |
| `src/components/ui/alert-dialog.tsx`              | 37   | `:slide-in-from-top-[48%]`                                     |
| `src/components/ui/alert.tsx`                     | 107  | `grid-cols-[1.25rem_minmax(0,1fr)]`                            |
| `src/components/ui/button.tsx`                    | 10   | `active:scale-[0.99]`                                          |
| `src/components/ui/button.tsx`                    | 12   | `active:scale-[0.99]`                                          |
| `src/components/ui/button.tsx`                    | 14   | `active:scale-[0.99]`                                          |
| `src/components/ui/button.tsx`                    | 16   | `active:scale-[0.99]`                                          |
| `src/components/ui/button.tsx`                    | 17   | `active:scale-[0.99]`                                          |
| `src/components/ui/button.tsx`                    | 20   | `hover:scale-[1.02]`                                           |
| `src/components/ui/button.tsx`                    | 20   | `active:scale-[0.98]`                                          |
| `src/components/ui/button.tsx`                    | 21   | `hover:scale-[1.02]`                                           |
| `src/components/ui/button.tsx`                    | 21   | `active:scale-[0.98]`                                          |
| `src/components/ui/button.tsx`                    | 23   | `border-[hsl(var(--stone-border))]`                            |
| `src/components/ui/button.tsx`                    | 23   | `active:scale-[0.99]`                                          |
| `src/components/ui/button.tsx`                    | 25   | `active:scale-[0.99]`                                          |
| `src/components/ui/button.tsx`                    | 31   | `data-[active=true]`                                           |
| `src/components/ui/button.tsx`                    | 31   | `data-[active=true]`                                           |
| `src/components/ui/button.tsx`                    | 34   | `data-[active=true]`                                           |
| `src/components/ui/button.tsx`                    | 34   | `data-[active=true]`                                           |
| `src/components/ui/checkbox.tsx`                  | 14   | `data-[state=checked]`                                         |
| `src/components/ui/checkbox.tsx`                  | 14   | `data-[state=checked]`                                         |
| `src/components/ui/command.tsx`                   | 64   | `max-h-[300px]`                                                |
| `src/components/ui/command.tsx`                   | 117  | `data-[disabled=true]`                                         |
| `src/components/ui/command.tsx`                   | 117  | `data-[selected='true']`                                       |
| `src/components/ui/command.tsx`                   | 117  | `data-[selected=true]`                                         |
| `src/components/ui/command.tsx`                   | 117  | `data-[disabled=true]`                                         |
| `src/components/ui/context-menu.tsx`              | 28   | `data-[state=open]`                                            |
| `src/components/ui/context-menu.tsx`              | 28   | `data-[state=open]`                                            |
| `src/components/ui/context-menu.tsx`              | 47   | `min-w-[8rem]`                                                 |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[state=open]`                                            |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[state=closed]`                                          |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[state=closed]`                                          |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[state=open]`                                            |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[state=closed]`                                          |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[state=open]`                                            |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[side=bottom]`                                           |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[side=left]`                                             |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[side=right]`                                            |
| `src/components/ui/context-menu.tsx`              | 47   | `data-[side=top]`                                              |
| `src/components/ui/context-menu.tsx`              | 63   | `min-w-[8rem]`                                                 |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[state=open]`                                            |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[state=closed]`                                          |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[state=closed]`                                          |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[state=open]`                                            |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[state=closed]`                                          |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[state=open]`                                            |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[side=bottom]`                                           |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[side=left]`                                             |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[side=right]`                                            |
| `src/components/ui/context-menu.tsx`              | 63   | `data-[side=top]`                                              |
| `src/components/ui/context-menu.tsx`              | 81   | `data-[disabled]`                                              |
| `src/components/ui/context-menu.tsx`              | 81   | `data-[disabled]`                                              |
| `src/components/ui/context-menu.tsx`              | 97   | `data-[disabled]`                                              |
| `src/components/ui/context-menu.tsx`              | 97   | `data-[disabled]`                                              |
| `src/components/ui/context-menu.tsx`              | 120  | `data-[disabled]`                                              |
| `src/components/ui/context-menu.tsx`              | 120  | `data-[disabled]`                                              |
| `src/components/ui/dialog.tsx`                    | 24   | `data-[state=open]`                                            |
| `src/components/ui/dialog.tsx`                    | 24   | `data-[state=closed]`                                          |
| `src/components/ui/dialog.tsx`                    | 24   | `data-[state=closed]`                                          |
| `src/components/ui/dialog.tsx`                    | 24   | `data-[state=open]`                                            |
| `src/components/ui/dialog.tsx`                    | 41   | `left-[50%]`                                                   |
| `src/components/ui/dialog.tsx`                    | 41   | `top-[50%]`                                                    |
| `src/components/ui/dialog.tsx`                    | 41   | `translate-x-[-50%]`                                           |
| `src/components/ui/dialog.tsx`                    | 41   | `translate-y-[-50%]`                                           |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=open]`                                            |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=closed]`                                          |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=closed]`                                          |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=open]`                                            |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=closed]`                                          |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=open]`                                            |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=closed]`                                          |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=closed]`                                          |
| `src/components/ui/dialog.tsx`                    | 41   | `:slide-out-to-top-[48%]`                                      |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=open]`                                            |
| `src/components/ui/dialog.tsx`                    | 41   | `data-[state=open]`                                            |
| `src/components/ui/dialog.tsx`                    | 41   | `:slide-in-from-top-[48%]`                                     |
| `src/components/ui/drawer.tsx`                    | 41   | `rounded-t-[10px]`                                             |
| `src/components/ui/drawer.tsx`                    | 46   | `w-[100px]`                                                    |
| `src/components/ui/dropdown-menu.tsx`             | 28   | `data-[state=open]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 28   | `data-[highlighted]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 28   | `data-[highlighted]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `min-w-[8rem]`                                                 |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[state=open]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[state=closed]`                                          |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[state=closed]`                                          |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[state=open]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[state=closed]`                                          |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[state=open]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[side=bottom]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[side=left]`                                             |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[side=right]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 47   | `data-[side=top]`                                              |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `min-w-[8rem]`                                                 |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[state=open]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[state=closed]`                                          |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[state=closed]`                                          |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[state=open]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[state=closed]`                                          |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[state=open]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[side=bottom]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[side=left]`                                             |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[side=right]`                                            |
| `src/components/ui/dropdown-menu.tsx`             | 64   | `data-[side=top]`                                              |
| `src/components/ui/dropdown-menu.tsx`             | 82   | `data-[disabled]`                                              |
| `src/components/ui/dropdown-menu.tsx`             | 82   | `data-[disabled]`                                              |
| `src/components/ui/dropdown-menu.tsx`             | 82   | `data-[highlighted]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 82   | `data-[highlighted]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 98   | `data-[disabled]`                                              |
| `src/components/ui/dropdown-menu.tsx`             | 98   | `data-[disabled]`                                              |
| `src/components/ui/dropdown-menu.tsx`             | 98   | `data-[highlighted]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 98   | `data-[highlighted]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 121  | `data-[disabled]`                                              |
| `src/components/ui/dropdown-menu.tsx`             | 121  | `data-[disabled]`                                              |
| `src/components/ui/dropdown-menu.tsx`             | 121  | `data-[highlighted]`                                           |
| `src/components/ui/dropdown-menu.tsx`             | 121  | `data-[highlighted]`                                           |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[state=open]`                                            |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[state=closed]`                                          |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[state=closed]`                                          |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[state=open]`                                            |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[state=closed]`                                          |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[state=open]`                                            |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[side=bottom]`                                           |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[side=left]`                                             |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[side=right]`                                            |
| `src/components/ui/hover-card.tsx`                | 19   | `data-[side=top]`                                              |
| `src/components/ui/input-otp.tsx`                 | 14   | `has-[:disabled]`                                              |
| `src/components/ui/menubar.tsx`                   | 39   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 39   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 56   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 56   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 75   | `min-w-[8rem]`                                                 |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[state=closed]`                                          |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[state=closed]`                                          |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[state=closed]`                                          |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[side=bottom]`                                           |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[side=left]`                                             |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[side=right]`                                            |
| `src/components/ui/menubar.tsx`                   | 75   | `data-[side=top]`                                              |
| `src/components/ui/menubar.tsx`                   | 94   | `min-w-[12rem]`                                                |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[state=closed]`                                          |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[state=closed]`                                          |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[state=open]`                                            |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[side=bottom]`                                           |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[side=left]`                                             |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[side=right]`                                            |
| `src/components/ui/menubar.tsx`                   | 94   | `data-[side=top]`                                              |
| `src/components/ui/menubar.tsx`                   | 112  | `data-[disabled]`                                              |
| `src/components/ui/menubar.tsx`                   | 112  | `data-[disabled]`                                              |
| `src/components/ui/menubar.tsx`                   | 128  | `data-[disabled]`                                              |
| `src/components/ui/menubar.tsx`                   | 128  | `data-[disabled]`                                              |
| `src/components/ui/menubar.tsx`                   | 151  | `data-[disabled]`                                              |
| `src/components/ui/menubar.tsx`                   | 151  | `data-[disabled]`                                              |
| `src/components/ui/navigation-menu.tsx`           | 41   | `data-[active]`                                                |
| `src/components/ui/navigation-menu.tsx`           | 41   | `data-[state=open]`                                            |
| `src/components/ui/navigation-menu.tsx`           | 55   | `top-[1px]`                                                    |
| `src/components/ui/navigation-menu.tsx`           | 55   | `group-data-[state=open]`                                      |
| `src/components/ui/navigation-menu.tsx`           | 69   | `data-[motion^=from-]`                                         |
| `src/components/ui/navigation-menu.tsx`           | 69   | `data-[motion^=to-]`                                           |
| `src/components/ui/navigation-menu.tsx`           | 69   | `data-[motion^=from-]`                                         |
| `src/components/ui/navigation-menu.tsx`           | 69   | `data-[motion^=to-]`                                           |
| `src/components/ui/navigation-menu.tsx`           | 69   | `data-[motion=from-end]`                                       |
| `src/components/ui/navigation-menu.tsx`           | 69   | `data-[motion=from-start]`                                     |
| `src/components/ui/navigation-menu.tsx`           | 69   | `data-[motion=to-end]`                                         |
| `src/components/ui/navigation-menu.tsx`           | 69   | `data-[motion=to-start]`                                       |
| `src/components/ui/navigation-menu.tsx`           | 86   | `h-[var(--radix-navigation-menu-viewport-height)]`             |
| `src/components/ui/navigation-menu.tsx`           | 86   | `data-[state=open]`                                            |
| `src/components/ui/navigation-menu.tsx`           | 86   | `data-[state=closed]`                                          |
| `src/components/ui/navigation-menu.tsx`           | 86   | `data-[state=closed]`                                          |
| `src/components/ui/navigation-menu.tsx`           | 86   | `data-[state=open]`                                            |
| `src/components/ui/navigation-menu.tsx`           | 86   | `md:w-[var(--radix-navigation-menu-viewport-width)]`           |
| `src/components/ui/navigation-menu.tsx`           | 103  | `z-[1]`                                                        |
| `src/components/ui/navigation-menu.tsx`           | 103  | `data-[state=visible]`                                         |
| `src/components/ui/navigation-menu.tsx`           | 103  | `data-[state=hidden]`                                          |
| `src/components/ui/navigation-menu.tsx`           | 103  | `data-[state=hidden]`                                          |
| `src/components/ui/navigation-menu.tsx`           | 103  | `data-[state=visible]`                                         |
| `src/components/ui/navigation-menu.tsx`           | 108  | `top-[60%]`                                                    |
| `src/components/ui/popover.tsx`                   | 20   | `data-[state=open]`                                            |
| `src/components/ui/popover.tsx`                   | 20   | `data-[state=closed]`                                          |
| `src/components/ui/popover.tsx`                   | 20   | `data-[state=closed]`                                          |
| `src/components/ui/popover.tsx`                   | 20   | `data-[state=open]`                                            |
| `src/components/ui/popover.tsx`                   | 20   | `data-[state=closed]`                                          |
| `src/components/ui/popover.tsx`                   | 20   | `data-[state=open]`                                            |
| `src/components/ui/popover.tsx`                   | 20   | `data-[side=bottom]`                                           |
| `src/components/ui/popover.tsx`                   | 20   | `data-[side=left]`                                             |
| `src/components/ui/popover.tsx`                   | 20   | `data-[side=right]`                                            |
| `src/components/ui/popover.tsx`                   | 20   | `data-[side=top]`                                              |
| `src/components/ui/resizable.tsx`                 | 11   | `data-[panel-group-direction=vertical]`                        |
| `src/components/ui/resizable.tsx`                 | 27   | `data-[panel-group-direction=vertical]`                        |
| `src/components/ui/resizable.tsx`                 | 27   | `data-[panel-group-direction=vertical]`                        |
| `src/components/ui/resizable.tsx`                 | 27   | `data-[panel-group-direction=vertical]`                        |
| `src/components/ui/resizable.tsx`                 | 27   | `data-[panel-group-direction=vertical]`                        |
| `src/components/ui/resizable.tsx`                 | 27   | `data-[panel-group-direction=vertical]`                        |
| `src/components/ui/resizable.tsx`                 | 27   | `data-[panel-group-direction=vertical]`                        |
| `src/components/ui/resizable.tsx`                 | 27   | `data-[panel-group-direction=vertical]`                        |
| `src/components/ui/scroll-area.tsx`               | 15   | `rounded-[inherit]`                                            |
| `src/components/ui/scroll-area.tsx`               | 33   | `p-[1px]`                                                      |
| `src/components/ui/scroll-area.tsx`               | 34   | `p-[1px]`                                                      |
| `src/components/ui/select.tsx`                    | 69   | `min-w-[8rem]`                                                 |
| `src/components/ui/select.tsx`                    | 69   | `data-[state=open]`                                            |
| `src/components/ui/select.tsx`                    | 69   | `data-[state=closed]`                                          |
| `src/components/ui/select.tsx`                    | 69   | `data-[state=closed]`                                          |
| `src/components/ui/select.tsx`                    | 69   | `data-[state=open]`                                            |
| `src/components/ui/select.tsx`                    | 69   | `data-[state=closed]`                                          |
| `src/components/ui/select.tsx`                    | 69   | `data-[state=open]`                                            |
| `src/components/ui/select.tsx`                    | 69   | `data-[side=bottom]`                                           |
| `src/components/ui/select.tsx`                    | 69   | `data-[side=left]`                                             |
| `src/components/ui/select.tsx`                    | 69   | `data-[side=right]`                                            |
| `src/components/ui/select.tsx`                    | 69   | `data-[side=top]`                                              |
| `src/components/ui/select.tsx`                    | 71   | `data-[side=bottom]`                                           |
| `src/components/ui/select.tsx`                    | 71   | `data-[side=left]`                                             |
| `src/components/ui/select.tsx`                    | 71   | `data-[side=right]`                                            |
| `src/components/ui/select.tsx`                    | 71   | `data-[side=top]`                                              |
| `src/components/ui/select.tsx`                    | 82   | `h-[var(--radix-select-trigger-height)]`                       |
| `src/components/ui/select.tsx`                    | 82   | `min-w-[var(--radix-select-trigger-width)]`                    |
| `src/components/ui/select.tsx`                    | 112  | `data-[disabled]`                                              |
| `src/components/ui/select.tsx`                    | 112  | `data-[disabled]`                                              |
| `src/components/ui/separator.tsx`                 | 16   | `h-[1px]`                                                      |
| `src/components/ui/separator.tsx`                 | 16   | `w-[1px]`                                                      |
| `src/components/ui/sheet.tsx`                     | 22   | `data-[state=open]`                                            |
| `src/components/ui/sheet.tsx`                     | 22   | `data-[state=closed]`                                          |
| `src/components/ui/sheet.tsx`                     | 22   | `data-[state=closed]`                                          |
| `src/components/ui/sheet.tsx`                     | 22   | `data-[state=open]`                                            |
| `src/components/ui/sheet.tsx`                     | 32   | `data-[state=open]`                                            |
| `src/components/ui/sheet.tsx`                     | 32   | `data-[state=closed]`                                          |
| `src/components/ui/sheet.tsx`                     | 32   | `data-[state=closed]`                                          |
| `src/components/ui/sheet.tsx`                     | 32   | `data-[state=open]`                                            |
| `src/components/ui/sheet.tsx`                     | 36   | `data-[state=closed]`                                          |
| `src/components/ui/sheet.tsx`                     | 36   | `data-[state=open]`                                            |
| `src/components/ui/sheet.tsx`                     | 38   | `data-[state=closed]`                                          |
| `src/components/ui/sheet.tsx`                     | 38   | `data-[state=open]`                                            |
| `src/components/ui/sheet.tsx`                     | 39   | `data-[state=closed]`                                          |
| `src/components/ui/sheet.tsx`                     | 39   | `data-[state=open]`                                            |
| `src/components/ui/sheet.tsx`                     | 41   | `data-[state=closed]`                                          |
| `src/components/ui/sheet.tsx`                     | 41   | `data-[state=open]`                                            |
| `src/components/ui/sheet.tsx`                     | 63   | `data-[state=open]`                                            |
| `src/components/ui/sidebar.tsx`                   | 132  | `has-[[data-variant=inset]`                                    |
| `src/components/ui/sidebar.tsx`                   | 172  | `w-[--sidebar-width]`                                          |
| `src/components/ui/sidebar.tsx`                   | 189  | `w-[--sidebar-width]`                                          |
| `src/components/ui/sidebar.tsx`                   | 215  | `w-[--sidebar-width]`                                          |
| `src/components/ui/sidebar.tsx`                   | 215  | `transition-[width]`                                           |
| `src/components/ui/sidebar.tsx`                   | 216  | `group-data-[collapsible=offcanvas]`                           |
| `src/components/ui/sidebar.tsx`                   | 217  | `group-data-[side=right]`                                      |
| `src/components/ui/sidebar.tsx`                   | 219  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 219  | `:w-[calc(var(--sidebar-width-icon)_+_theme(spacing.4))]`      |
| `src/components/ui/sidebar.tsx`                   | 220  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 220  | `:w-[--sidebar-width-icon]`                                    |
| `src/components/ui/sidebar.tsx`                   | 225  | `w-[--sidebar-width]`                                          |
| `src/components/ui/sidebar.tsx`                   | 225  | `transition-[left,right,width]`                                |
| `src/components/ui/sidebar.tsx`                   | 227  | `group-data-[collapsible=offcanvas]`                           |
| `src/components/ui/sidebar.tsx`                   | 227  | `:left-[calc(var(--sidebar-width)*-1)]`                        |
| `src/components/ui/sidebar.tsx`                   | 228  | `group-data-[collapsible=offcanvas]`                           |
| `src/components/ui/sidebar.tsx`                   | 228  | `:right-[calc(var(--sidebar-width)*-1)]`                       |
| `src/components/ui/sidebar.tsx`                   | 231  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 231  | `:w-[calc(var(--sidebar-width-icon)_+_theme(spacing.4)_+2px)]` |
| `src/components/ui/sidebar.tsx`                   | 232  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 232  | `:w-[--sidebar-width-icon]`                                    |
| `src/components/ui/sidebar.tsx`                   | 232  | `group-data-[side=left]`                                       |
| `src/components/ui/sidebar.tsx`                   | 232  | `group-data-[side=right]`                                      |
| `src/components/ui/sidebar.tsx`                   | 239  | `group-data-[variant=floating]`                                |
| `src/components/ui/sidebar.tsx`                   | 239  | `group-data-[variant=floating]`                                |
| `src/components/ui/sidebar.tsx`                   | 239  | `group-data-[variant=floating]`                                |
| `src/components/ui/sidebar.tsx`                   | 239  | `group-data-[variant=floating]`                                |
| `src/components/ui/sidebar.tsx`                   | 289  | `after:w-[2px]`                                                |
| `src/components/ui/sidebar.tsx`                   | 289  | `group-data-[side=left]`                                       |
| `src/components/ui/sidebar.tsx`                   | 289  | `group-data-[side=right]`                                      |
| `src/components/ui/sidebar.tsx`                   | 292  | `group-data-[collapsible=offcanvas]`                           |
| `src/components/ui/sidebar.tsx`                   | 292  | `group-data-[collapsible=offcanvas]`                           |
| `src/components/ui/sidebar.tsx`                   | 292  | `group-data-[collapsible=offcanvas]`                           |
| `src/components/ui/sidebar.tsx`                   | 311  | `peer-data-[variant=inset]`                                    |
| `src/components/ui/sidebar.tsx`                   | 311  | `:min-h-[calc(100svh-theme(spacing.4))]`                       |
| `src/components/ui/sidebar.tsx`                   | 311  | `md:peer-data-[variant=inset]`                                 |
| `src/components/ui/sidebar.tsx`                   | 311  | `md:peer-data-[state=collapsed]`                               |
| `src/components/ui/sidebar.tsx`                   | 311  | `:peer-data-[variant=inset]`                                   |
| `src/components/ui/sidebar.tsx`                   | 311  | `md:peer-data-[variant=inset]`                                 |
| `src/components/ui/sidebar.tsx`                   | 311  | `md:peer-data-[variant=inset]`                                 |
| `src/components/ui/sidebar.tsx`                   | 311  | `md:peer-data-[variant=inset]`                                 |
| `src/components/ui/sidebar.tsx`                   | 389  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 424  | `transition-[margin,opa]`                                      |
| `src/components/ui/sidebar.tsx`                   | 425  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 425  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 448  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 494  | `transition-[width,height,padding]`                            |
| `src/components/ui/sidebar.tsx`                   | 494  | `group-has-[[data-sidebar=menu-action]`                        |
| `src/components/ui/sidebar.tsx`                   | 494  | `data-[active=true]`                                           |
| `src/components/ui/sidebar.tsx`                   | 494  | `data-[active=true]`                                           |
| `src/components/ui/sidebar.tsx`                   | 494  | `data-[active=true]`                                           |
| `src/components/ui/sidebar.tsx`                   | 494  | `data-[state=open]`                                            |
| `src/components/ui/sidebar.tsx`                   | 494  | `data-[state=open]`                                            |
| `src/components/ui/sidebar.tsx`                   | 494  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 494  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 500  | `shadow-[0_0_0_1px_hsl(var(--sidebar-border))]`                |
| `src/components/ui/sidebar.tsx`                   | 500  | `hover:shadow-[0_0_0_1px_hsl(var(--sidebar-accent))]`          |
| `src/components/ui/sidebar.tsx`                   | 505  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 591  | `peer-data-[size=sm]`                                          |
| `src/components/ui/sidebar.tsx`                   | 592  | `peer-data-[size=default]`                                     |
| `src/components/ui/sidebar.tsx`                   | 593  | `peer-data-[size=lg]`                                          |
| `src/components/ui/sidebar.tsx`                   | 594  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 596  | `data-[state=open]`                                            |
| `src/components/ui/sidebar.tsx`                   | 596  | `peer-data-[active=true]`                                      |
| `src/components/ui/sidebar.tsx`                   | 612  | `peer-data-[active=true]`                                      |
| `src/components/ui/sidebar.tsx`                   | 613  | `peer-data-[size=sm]`                                          |
| `src/components/ui/sidebar.tsx`                   | 614  | `peer-data-[size=default]`                                     |
| `src/components/ui/sidebar.tsx`                   | 615  | `peer-data-[size=lg]`                                          |
| `src/components/ui/sidebar.tsx`                   | 616  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 645  | `max-w-[--skeleton-width]`                                     |
| `src/components/ui/sidebar.tsx`                   | 665  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sidebar.tsx`                   | 697  | `data-[active=true]`                                           |
| `src/components/ui/sidebar.tsx`                   | 697  | `data-[active=true]`                                           |
| `src/components/ui/sidebar.tsx`                   | 700  | `group-data-[collapsible=icon]`                                |
| `src/components/ui/sonner.tsx`                    | 13   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 13   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 13   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 13   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 13   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 13   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 13   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 13   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 14   | `group-[.toast]`                                               |
| `src/components/ui/sonner.tsx`                    | 14   | `group-[.toast]`                                               |
| `src/components/ui/sonner.tsx`                    | 15   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 15   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 16   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 16   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 17   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 17   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 18   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 18   | `group-[.toaster]`                                             |
| `src/components/ui/sonner.tsx`                    | 19   | `group-[.toast]`                                               |
| `src/components/ui/sonner.tsx`                    | 19   | `group-[.toast]`                                               |
| `src/components/ui/sonner.tsx`                    | 20   | `group-[.toast]`                                               |
| `src/components/ui/sonner.tsx`                    | 20   | `group-[.toast]`                                               |
| `src/components/ui/switch.tsx`                    | 12   | `data-[state=checked]`                                         |
| `src/components/ui/switch.tsx`                    | 12   | `data-[state=unchecked]`                                       |
| `src/components/ui/switch.tsx`                    | 20   | `data-[state=checked]`                                         |
| `src/components/ui/switch.tsx`                    | 20   | `data-[state=unchecked]`                                       |
| `src/components/ui/table.tsx`                     | 47   | `data-[state=selected]`                                        |
| `src/components/ui/tabs.tsx`                      | 30   | `data-[state=active]`                                          |
| `src/components/ui/tabs.tsx`                      | 30   | `data-[state=active]`                                          |
| `src/components/ui/tabs.tsx`                      | 30   | `data-[state=active]`                                          |
| `src/components/ui/textarea.tsx`                  | 12   | `min-h-[80px]`                                                 |
| `src/components/ui/toast.tsx`                     | 17   | `md:max-w-[420px]`                                             |
| `src/components/ui/toast.tsx`                     | 26   | `data-[swipe=cancel]`                                          |
| `src/components/ui/toast.tsx`                     | 26   | `data-[swipe=end]`                                             |
| `src/components/ui/toast.tsx`                     | 26   | `:translate-x-[var(--radix-toast-swipe-end-x)]`                |
| `src/components/ui/toast.tsx`                     | 26   | `data-[swipe=move]`                                            |
| `src/components/ui/toast.tsx`                     | 26   | `:translate-x-[var(--radix-toast-swipe-move-x)]`               |
| `src/components/ui/toast.tsx`                     | 26   | `data-[swipe=move]`                                            |
| `src/components/ui/toast.tsx`                     | 26   | `data-[state=open]`                                            |
| `src/components/ui/toast.tsx`                     | 26   | `data-[state=closed]`                                          |
| `src/components/ui/toast.tsx`                     | 26   | `data-[swipe=end]`                                             |
| `src/components/ui/toast.tsx`                     | 26   | `data-[state=closed]`                                          |
| `src/components/ui/toast.tsx`                     | 26   | `data-[state=closed]`                                          |
| `src/components/ui/toast.tsx`                     | 26   | `data-[state=open]`                                            |
| `src/components/ui/toast.tsx`                     | 26   | `data-[state=open]`                                            |
| `src/components/ui/toast.tsx`                     | 61   | `group-[.destructive]`                                         |
| `src/components/ui/toast.tsx`                     | 61   | `group-[.destructive]`                                         |
| `src/components/ui/toast.tsx`                     | 61   | `group-[.destructive]`                                         |
| `src/components/ui/toast.tsx`                     | 61   | `group-[.destructive]`                                         |
| `src/components/ui/toast.tsx`                     | 61   | `group-[.destructive]`                                         |
| `src/components/ui/toggle.tsx`                    | 8    | `data-[state=on]`                                              |
| `src/components/ui/toggle.tsx`                    | 8    | `data-[state=on]`                                              |
| `src/components/ui/tooltip.tsx`                   | 20   | `data-[state=closed]`                                          |
| `src/components/ui/tooltip.tsx`                   | 20   | `data-[state=closed]`                                          |
| `src/components/ui/tooltip.tsx`                   | 20   | `data-[state=closed]`                                          |
| `src/components/ui/tooltip.tsx`                   | 20   | `data-[side=bottom]`                                           |
| `src/components/ui/tooltip.tsx`                   | 20   | `data-[side=left]`                                             |
| `src/components/ui/tooltip.tsx`                   | 20   | `data-[side=right]`                                            |
| `src/components/ui/tooltip.tsx`                   | 20   | `data-[side=top]`                                              |
| `src/pages/LegalPage.tsx`                         | 127  | `sm:min-w-[220px]`                                             |
| `src/pages/MenuLibrary.tsx`                       | 215  | `text-[11px]`                                                  |
| `src/pages/admin/toolkits/MenuFeedbackReview.tsx` | 240  | `w-[140px]`                                                    |
| `src/pages/admin/toolkits/MenuFeedbackReview.tsx` | 251  | `w-[180px]`                                                    |
| `src/pages/admin/toolkits/MenuFeedbackReview.tsx` | 336  | `max-w-[200px]`                                                |
| `src/pages/admin/toolkits/Monetization.tsx`       | 325  | `text-[11px]`                                                  |

### z: 5 occurrences

| File                                   | Line | Class  |
| -------------------------------------- | ---- | ------ |
| `src/components/RecipeModal.tsx`       | 30   | `z-10` |
| `src/components/RecipeModal.tsx`       | 138  | `z-10` |
| `src/components/RecipeTeaser.tsx`      | 49   | `z-10` |
| `src/components/RecipeTeaser.tsx`      | 154  | `z-10` |
| `src/components/admin/AdminLayout.tsx` | 166  | `z-40` |

### font: 2 occurrences

| File                                        | Line | Class         |
| ------------------------------------------- | ---- | ------------- |
| `src/pages/MenuLibrary.tsx`                 | 215  | `text-[11px]` |
| `src/pages/admin/toolkits/Monetization.tsx` | 325  | `text-[11px]` |

### gold: 146 occurrences

| File                                                               | Line | Class             |
| ------------------------------------------------------------------ | ---- | ----------------- |
| `src/components/AppHeader.tsx`                                     | 164  | `text-gold`       |
| `src/components/AuthModal.tsx`                                     | 128  | `text-primary`    |
| `src/components/AuthModal.tsx`                                     | 128  | `text-primary/80` |
| `src/components/AuthModal.tsx`                                     | 128  | `text-primary/70` |
| `src/components/AuthModal.tsx`                                     | 136  | `text-primary`    |
| `src/components/AuthModal.tsx`                                     | 136  | `text-primary/80` |
| `src/components/AuthModal.tsx`                                     | 136  | `text-primary/70` |
| `src/components/EquipmentAccordion.tsx`                            | 153  | `text-gold`       |
| `src/components/EquipmentAccordion.tsx`                            | 241  | `text-gold`       |
| `src/components/FeedbackModal.tsx`                                 | 115  | `text-primary`    |
| `src/components/InputForm.tsx`                                     | 292  | `text-gold`       |
| `src/components/InputForm.tsx`                                     | 310  | `text-gold`       |
| `src/components/InputForm.tsx`                                     | 330  | `text-gold`       |
| `src/components/InputForm.tsx`                                     | 354  | `text-gold`       |
| `src/components/InputForm.tsx`                                     | 384  | `text-gold`       |
| `src/components/InputForm.tsx`                                     | 432  | `text-gold`       |
| `src/components/InputForm.tsx`                                     | 470  | `text-gold`       |
| `src/components/LocationInput.tsx`                                 | 167  | `text-gold`       |
| `src/components/LocationInput.tsx`                                 | 196  | `text-gold`       |
| `src/components/LocationInput.tsx`                                 | 234  | `text-gold`       |
| `src/components/LocationInput.tsx`                                 | 234  | `text-gold`       |
| `src/components/LocationInput.tsx`                                 | 251  | `text-gold`       |
| `src/components/MenuFeedback.tsx`                                  | 206  | `text-gold`       |
| `src/components/MenuFeedback.tsx`                                  | 216  | `text-gold`       |
| `src/components/MenuOutput.tsx`                                    | 60   | `text-gold`       |
| `src/components/MenuOutput.tsx`                                    | 72   | `text-gold`       |
| `src/components/MenuOutput.tsx`                                    | 81   | `text-gold`       |
| `src/components/MenuOutput.tsx`                                    | 83   | `text-gold`       |
| `src/components/MenuOutput.tsx`                                    | 125  | `text-gold`       |
| `src/components/MenuOutput.tsx`                                    | 126  | `text-gold`       |
| `src/components/PreferencesAccordion.tsx`                          | 156  | `text-gold`       |
| `src/components/RecipeModal.tsx`                                   | 51   | `text-gold`       |
| `src/components/RecipeModal.tsx`                                   | 57   | `text-gold`       |
| `src/components/RecipeModal.tsx`                                   | 69   | `text-gold`       |
| `src/components/RecipeModal.tsx`                                   | 78   | `text-gold`       |
| `src/components/RecipeModal.tsx`                                   | 91   | `text-gold`       |
| `src/components/RecipeModal.tsx`                                   | 116  | `text-gold`       |
| `src/components/RecipeModal.tsx`                                   | 122  | `text-gold`       |
| `src/components/RecipeModal.tsx`                                   | 128  | `text-gold`       |
| `src/components/RecipeTeaser.tsx`                                  | 83   | `text-gold`       |
| `src/components/RecipeTeaser.tsx`                                  | 89   | `text-gold`       |
| `src/components/RecipeTeaser.tsx`                                  | 101  | `text-gold`       |
| `src/components/RecipeTeaser.tsx`                                  | 107  | `text-gold`       |
| `src/components/RecipeTeaser.tsx`                                  | 119  | `text-gold`       |
| `src/components/RecipeTeaser.tsx`                                  | 142  | `text-gold`       |
| `src/components/SeasonalAtmosphereSelector.tsx`                    | 64   | `text-gold`       |
| `src/components/UpgradeTriggerModal.tsx`                           | 168  | `text-gold`       |
| `src/components/UpgradeTriggerModal.tsx`                           | 186  | `text-primary`    |
| `src/components/UpgradeTriggerModal.tsx`                           | 197  | `text-primary`    |
| `src/components/account/AccountLayout.tsx`                         | 77   | `text-gold`       |
| `src/components/account/AccountLayout.tsx`                         | 77   | `text-gold`       |
| `src/components/account/ProfileAvatarUpload.tsx`                   | 72   | `text-primary`    |
| `src/components/admin/AdminLayout.tsx`                             | 115  | `text-primary`    |
| `src/components/legal/AgeVerificationGate.tsx`                     | 84   | `text-primary`    |
| `src/components/legal/LegalText.tsx`                               | 28   | `text-primary`    |
| `src/components/legal/LegalText.tsx`                               | 59   | `text-primary`    |
| `src/components/legal/TermsAcceptance.tsx`                         | 54   | `text-primary`    |
| `src/components/legal/TermsAcceptance.tsx`                         | 54   | `text-primary/80` |
| `src/components/legal/TermsAcceptance.tsx`                         | 76   | `text-primary`    |
| `src/components/legal/TermsAcceptance.tsx`                         | 76   | `text-primary/80` |
| `src/components/menu-output/MenuDishList.tsx`                      | 57   | `text-gold`       |
| `src/components/menu-output/MenuDishList.tsx`                      | 65   | `text-gold`       |
| `src/components/menu-output/MenuDishList.tsx`                      | 96   | `text-gold`       |
| `src/components/menu-output/MenuDishList.tsx`                      | 102  | `text-gold`       |
| `src/components/menu-output/MenuDishList.tsx`                      | 108  | `text-gold`       |
| `src/components/menu-output/MenuDishList.tsx`                      | 114  | `text-gold`       |
| `src/components/pricing/CancellationModal.tsx`                     | 115  | `text-gold`       |
| `src/components/pricing/ChangePlanModal.tsx`                       | 158  | `text-primary`    |
| `src/components/pricing/CheckoutCard.tsx`                          | 104  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 205  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 230  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 265  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 278  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 289  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 293  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 297  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 331  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 337  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 343  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 357  | `text-primary`    |
| `src/components/pricing/PaywallModal.tsx`                          | 369  | `text-primary`    |
| `src/components/pricing/PaywallModal.tsx`                          | 399  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 403  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 407  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 433  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 441  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 447  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 455  | `text-gold`       |
| `src/components/pricing/PaywallModal.tsx`                          | 470  | `text-primary`    |
| `src/components/pricing/PaywallModal.tsx`                          | 482  | `text-primary`    |
| `src/components/pricing/PlanCard.tsx`                              | 62   | `text-primary`    |
| `src/components/pricing/PlanCard.tsx`                              | 63   | `text-primary`    |
| `src/components/pricing/PricingCard.tsx`                           | 235  | `text-gold`       |
| `src/components/pricing/PricingCard.tsx`                           | 249  | `text-gold`       |
| `src/components/pricing/PricingCard.tsx`                           | 271  | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 88   | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 92   | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 106  | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 110  | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 114  | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 118  | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 214  | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 255  | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 259  | `text-gold`       |
| `src/components/pricing/PricingSection.tsx`                        | 263  | `text-gold`       |
| `src/components/pricing/RefundPolicyLink.tsx`                      | 25   | `text-gold`       |
| `src/components/pricing/RefundPolicyLink.tsx`                      | 25   | `text-gold/80`    |
| `src/components/pricing/UsageDisplay.tsx`                          | 57   | `text-gold`       |
| `src/components/ui/badge.tsx`                                      | 11   | `text-primary`    |
| `src/components/ui/button.tsx`                                     | 10   | `text-primary`    |
| `src/components/ui/button.tsx`                                     | 18   | `text-primary`    |
| `src/components/ui/button.tsx`                                     | 23   | `text-gold`       |
| `src/components/ui/button.tsx`                                     | 34   | `text-gold`       |
| `src/components/ui/calendar.tsx`                                   | 38   | `text-primary`    |
| `src/components/ui/calendar.tsx`                                   | 38   | `text-primary`    |
| `src/components/ui/calendar.tsx`                                   | 38   | `text-primary`    |
| `src/components/ui/checkbox.tsx`                                   | 14   | `text-primary`    |
| `src/components/ui/radio-group.tsx`                                | 23   | `text-primary`    |
| `src/components/ui/sonner.tsx`                                     | 19   | `text-primary`    |
| `src/pages/AccountBilling.tsx`                                     | 419  | `text-gold`       |
| `src/pages/AccountBilling.tsx`                                     | 419  | `text-gold/80`    |
| `src/pages/AccountBilling.tsx`                                     | 451  | `text-gold`       |
| `src/pages/AccountSettings.tsx`                                    | 185  | `text-gold`       |
| `src/pages/AccountSettings.tsx`                                    | 204  | `text-gold`       |
| `src/pages/CheckoutReturn.tsx`                                     | 165  | `text-gold`       |
| `src/pages/CheckoutReturn.tsx`                                     | 190  | `text-gold`       |
| `src/pages/LegalPage.tsx`                                          | 100  | `text-primary`    |
| `src/pages/MenuLibrary.tsx`                                        | 215  | `text-gold`       |
| `src/pages/MenuLibrary.tsx`                                        | 217  | `text-gold`       |
| `src/pages/MenuView.tsx`                                           | 370  | `text-gold`       |
| `src/pages/MenuView.tsx`                                           | 384  | `text-gold`       |
| `src/pages/MenuView.tsx`                                           | 385  | `text-gold`       |
| `src/pages/Support.tsx`                                            | 52   | `text-primary`    |
| `src/pages/Support.tsx`                                            | 58   | `text-primary`    |
| `src/pages/Support.tsx`                                            | 58   | `text-primary/80` |
| `src/pages/admin/toolkits/MenuFeedbackReview.tsx`                  | 307  | `text-primary`    |
| `src/pages/admin/toolkits/Options.tsx`                             | 487  | `text-primary`    |
| `src/pages/admin/toolkits/Options.tsx`                             | 533  | `text-primary`    |
| `src/pages/admin/toolkits/Purchases.tsx`                           | 171  | `text-primary`    |
| `src/pages/admin/toolkits/components/EntitlementsAndLimitsTab.tsx` | 101  | `text-gold`       |
| `src/pages/admin/toolkits/components/HealthChecksTab.tsx`          | 77   | `text-primary`    |
| `src/pages/admin/toolkits/components/HealthChecksTab.tsx`          | 113  | `text-primary`    |
| `src/pages/admin/toolkits/components/HealthChecksTab.tsx`          | 114  | `text-primary`    |
| `src/pages/admin/toolkits/components/OffersAndPricesTab.tsx`       | 465  | `text-gold`       |
| `src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx`       | 177  | `text-gold`       |
| `src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx`       | 231  | `text-gold`       |

### raw: 0 occurrences

| File | Line | Class |
| ---- | ---- | ----- |

## Phase 1 measured token pairs (actual CSS)

| Mode  | Text                   | Background  | After ratio |
| ----- | ---------------------- | ----------- | ----------- |
| light | foreground             | background  | 13.66:1     |
| light | muted-foreground       | background  | 5.88:1      |
| light | stone                  | background  | 5.88:1      |
| light | caption                | background  | 6.89:1      |
| light | gold-text              | background  | 6.52:1      |
| light | success-text           | background  | 6.26:1      |
| light | destructive-text       | background  | 7.79:1      |
| light | warning-text           | background  | 7.06:1      |
| light | charcoal               | background  | 13.66:1     |
| light | foreground             | card        | 13.14:1     |
| light | muted-foreground       | card        | 5.65:1      |
| light | stone                  | card        | 5.65:1      |
| light | caption                | card        | 6.63:1      |
| light | gold-text              | card        | 6.27:1      |
| light | success-text           | card        | 6.02:1      |
| light | destructive-text       | card        | 7.50:1      |
| light | warning-text           | card        | 6.79:1      |
| light | charcoal               | card        | 13.14:1     |
| light | foreground             | popover     | 13.66:1     |
| light | muted-foreground       | popover     | 5.88:1      |
| light | stone                  | popover     | 5.88:1      |
| light | caption                | popover     | 6.89:1      |
| light | gold-text              | popover     | 6.52:1      |
| light | success-text           | popover     | 6.26:1      |
| light | destructive-text       | popover     | 7.79:1      |
| light | warning-text           | popover     | 7.06:1      |
| light | charcoal               | popover     | 13.66:1     |
| light | foreground             | muted       | 11.94:1     |
| light | muted-foreground       | muted       | 5.14:1      |
| light | stone                  | muted       | 5.14:1      |
| light | caption                | muted       | 6.03:1      |
| light | gold-text              | muted       | 5.70:1      |
| light | success-text           | muted       | 5.48:1      |
| light | destructive-text       | muted       | 6.82:1      |
| light | warning-text           | muted       | 6.18:1      |
| light | charcoal               | muted       | 11.94:1     |
| light | primary-foreground     | primary     | 6.55:1      |
| light | secondary-foreground   | secondary   | 6.59:1      |
| light | accent-foreground      | accent      | 6.12:1      |
| light | destructive-foreground | destructive | 8.04:1      |
| light | success-foreground     | success     | 6.46:1      |
| light | warning-foreground     | warning     | 6.00:1      |
| light | hero-foreground        | hero        | 13.66:1     |
| light | ivory                  | charcoal    | 13.66:1     |
| dark  | foreground             | background  | 16.43:1     |
| dark  | muted-foreground       | background  | 6.52:1      |
| dark  | stone                  | background  | 6.52:1      |
| dark  | caption                | background  | 8.41:1      |
| dark  | gold-text              | background  | 10.14:1     |
| dark  | success-text           | background  | 10.13:1     |
| dark  | destructive-text       | background  | 7.84:1      |
| dark  | warning-text           | background  | 12.03:1     |
| dark  | charcoal               | background  | 16.43:1     |
| dark  | foreground             | card        | 15.10:1     |
| dark  | muted-foreground       | card        | 5.99:1      |
| dark  | stone                  | card        | 5.99:1      |
| dark  | caption                | card        | 7.73:1      |
| dark  | gold-text              | card        | 9.32:1      |
| dark  | success-text           | card        | 9.30:1      |
| dark  | destructive-text       | card        | 7.21:1      |
| dark  | warning-text           | card        | 11.05:1     |
| dark  | charcoal               | card        | 15.10:1     |
| dark  | foreground             | popover     | 16.43:1     |
| dark  | muted-foreground       | popover     | 6.52:1      |
| dark  | stone                  | popover     | 6.52:1      |
| dark  | caption                | popover     | 8.41:1      |
| dark  | gold-text              | popover     | 10.14:1     |
| dark  | success-text           | popover     | 10.13:1     |
| dark  | destructive-text       | popover     | 7.84:1      |
| dark  | warning-text           | popover     | 12.03:1     |
| dark  | charcoal               | popover     | 16.43:1     |
| dark  | foreground             | muted       | 12.77:1     |
| dark  | muted-foreground       | muted       | 5.07:1      |
| dark  | stone                  | muted       | 5.07:1      |
| dark  | caption                | muted       | 6.54:1      |
| dark  | gold-text              | muted       | 7.88:1      |
| dark  | success-text           | muted       | 7.87:1      |
| dark  | destructive-text       | muted       | 6.10:1      |
| dark  | warning-text           | muted       | 9.35:1      |
| dark  | charcoal               | muted       | 12.77:1     |
| dark  | primary-foreground     | primary     | 7.59:1      |
| dark  | secondary-foreground   | secondary   | 8.21:1      |
| dark  | accent-foreground      | accent      | 7.59:1      |
| dark  | destructive-foreground | destructive | 9.62:1      |
| dark  | success-foreground     | success     | 6.07:1      |
| dark  | warning-foreground     | warning     | 6.34:1      |
| dark  | hero-foreground        | hero        | 13.66:1     |
| dark  | ivory                  | charcoal    | 16.43:1     |

## Phase 2 toast inventory (before removing redundant mount)

All 118 source lines use Sonner (117 calls plus one matched comment); zero application calls use legacy useToast. The unused legacy mount was removed; no producer migration was needed. Root regression emits through Sonner for each inventoried producer module.

```text
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:79:      toast.error(t.bilingualCopyRequired);
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:84:      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:94:      toast.error(t.copyInvalid);
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:99:      toast.error(t.copyInvalid);
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:114:        toast.error(isEditConflict(error) ? t.conflict : error.message);
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:118:      toast.success(t.saved || "Copy updated successfully");
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:133:      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:148:        toast.error(isEditConflict(error) ? t.conflict : error.message);
src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx:152:      toast.success(t.saved || "Setting updated successfully");
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:91:      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:107:          toast.error(t.conflict);
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:109:          toast.error(t.overrideSubscribersNote || "Active subscribers require explicit override.");
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:111:          toast.error(t.oneOfferRequired);
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:113:          toast.error(error.message || t.unavailable);
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:118:      toast.success(t.saved || "Setting updated successfully");
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:133:      toast.error(t.validPriceRequired);
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:137:      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:154:        toast.error(t.unavailable);
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:158:      toast.success(t.synced || "Price synced with Stripe successfully");
src/pages/admin/toolkits/components/OffersAndPricesTab.tsx:164:      toast.error(err instanceof Error ? err.message : "Sync failed");
src/pages/admin/toolkits/components/EntitlementsAndLimitsTab.tsx:61:      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
src/pages/admin/toolkits/components/EntitlementsAndLimitsTab.tsx:76:        toast.error(isEditConflict(error) ? t.conflict : error.message);
src/pages/admin/toolkits/components/EntitlementsAndLimitsTab.tsx:80:      toast.success(t.saved || "Setting updated successfully");
src/pages/admin/toolkits/Options.tsx:156:        toast.error(error.message || t.unavailable);
src/pages/admin/toolkits/Options.tsx:158:        toast.success(t.saveChanges);
src/pages/admin/toolkits/Options.tsx:164:      toast.error(err instanceof Error ? err.message : t.unavailable);
src/pages/admin/toolkits/Options.tsx:181:        toast.error(error.message || t.unavailable);
src/pages/admin/toolkits/Options.tsx:183:        toast.success(t.restored);
src/pages/admin/toolkits/Options.tsx:189:      toast.error(err instanceof Error ? err.message : t.unavailable);
src/pages/admin/toolkits/Options.tsx:207:        toast.error(error.message || t.unavailable);
src/pages/admin/toolkits/Options.tsx:209:        toast.success(t.saveChanges);
src/pages/admin/toolkits/Options.tsx:215:      toast.error(err instanceof Error ? err.message : t.unavailable);
src/pages/admin/toolkits/Monetization.tsx:91:      toast.error(isEditConflict(error) ? t.conflict : t.unavailable);
src/pages/admin/toolkits/Monetization.tsx:94:    toast.success(t.restored);
src/pages/MenuView.tsx:108:          toast.error(
src/pages/MenuView.tsx:123:          toast.success(
src/pages/MenuView.tsx:139:        toast.error(
src/pages/admin/toolkits/MenuDishReview.tsx:90:      toast.error(t.menuView.notFoundDescription);
src/pages/MenuLibrary.tsx:89:        toast.success(t.library.paidDeleted, {
src/pages/MenuLibrary.tsx:95:      else toast.success(t.messages.menuDeleted);
src/pages/MenuLibrary.tsx:104:      toast.error(t.messages.failedToDeleteMenu);
src/pages/Index.tsx:91:      toast.error(decodeURIComponent(err.replace(/\+/g, " ")));
src/pages/Index.tsx:187:        toast.error(message);
src/pages/Index.tsx:236:      toast.error(t.messages.somethingWentWrong);
src/pages/Pricing.tsx:38:      toast.success(t.pricing.subscriptionSuccess || "Subscription activated!");
src/pages/Pricing.tsx:60:      toast.info(t.pricing.subscriptionCanceled || "Checkout canceled");
src/pages/AccountSettings.tsx:96:      toast.error(t.messages.displayNameTooLong);
src/pages/AccountSettings.tsx:108:      toast.success(t.messages.profileUpdated);
src/pages/AccountSettings.tsx:111:      toast.error(t.messages.failedToUpdateProfile);
src/pages/AccountSettings.tsx:119:      toast.error(t.messages.passwordConfirmationRequired);
src/pages/AccountSettings.tsx:124:      toast.error(t.messages.passwordTooShort);
src/pages/AccountSettings.tsx:129:      toast.error(t.messages.passwordsDoNotMatch);
src/pages/AccountSettings.tsx:140:      toast.success(t.messages.passwordSet);
src/pages/AccountSettings.tsx:143:      toast.error(t.messages.failedToSetPassword);
src/pages/AccountPurchasedMenus.tsx:120:      toast.success(copy.restoreSuccess, {
src/pages/AccountPurchasedMenus.tsx:129:      toast.error(copy[restoreErrorKey(error)]);
src/pages/AccountPurchasedMenus.tsx:164:      toast.success(permanently ? copy.permanentDeleteSuccess : t.library.paidDeleted);
src/pages/AccountPurchasedMenus.tsx:172:      toast.error(permanently ? copy.permanentDeleteFailed : t.messages.failedToDeleteMenu);
src/hooks/useStripeSubscription.ts:202:        toast.error(errors.authentication_required);
src/hooks/useStripeSubscription.ts:227:          toast.error(message);
src/hooks/useStripeSubscription.ts:233:          toast.success(t.billing.resumed);
src/hooks/useStripeSubscription.ts:242:            toast.info(t.billing.updating);
src/hooks/useStripeSubscription.ts:252:        toast.error(message);
src/hooks/useStripeSubscription.ts:274:        toast.error(errors.authentication_required);
src/hooks/useStripeSubscription.ts:297:          if (code === "cancellation_already_scheduled") toast.info(message);
src/hooks/useStripeSubscription.ts:298:          else toast.error(message);
src/hooks/useStripeSubscription.ts:306:        toast.error(message);
src/hooks/useStripeSubscription.ts:328:        toast.error(message);
src/hooks/useStripeSubscription.ts:331:      toast.success(t.billing.resumed);
src/hooks/useStripeSubscription.ts:335:      toast.error(errors.resume_unavailable);
src/hooks/useMenuOutputActions.ts:103:      toast.error(t.messages.failedToSaveMenu);
src/hooks/useMenuOutputActions.ts:125:        toast.error(t.messages.somethingWentWrong);
src/hooks/useMenuOutputActions.ts:137:      toast.error(t.messages.somethingWentWrong);
src/hooks/useMenuOutputActions.ts:161:        toast.error(t.exportFailures.failedNoCredit);
src/hooks/useMenuOutputActions.ts:182:        toast.error(t.messages.somethingWentWrong);
src/hooks/useMenuOutputActions.ts:190:      toast.error(t.messages.somethingWentWrong);
src/hooks/useMenuOutputActions.ts:199:      toast.error(t.messages.somethingWentWrong);
src/hooks/useMenuOutputActions.ts:237:        toast.error(
src/hooks/useMenuOutputActions.ts:244:      toast.error(
src/hooks/useAuthForm.ts:81:      if (error) toast.error(error.message);
src/hooks/useAuthForm.ts:83:      toast.error(t.messages.googleSignInFailed);
src/hooks/useAuthForm.ts:92:      toast.error(t.messages.pleaseEnterEmail);
src/hooks/useAuthForm.ts:97:      toast.error(t.messages.pleaseEnterValidEmail);
src/hooks/useAuthForm.ts:142:      toast.error(t.auth.enterPassword);
src/hooks/useAuthForm.ts:153:          toast.error(t.auth.invalidCredentials);
src/hooks/useAuthForm.ts:158:          toast.error(error.message);
src/hooks/useAuthForm.ts:164:      toast.error(t.messages.somethingWentWrong);
src/hooks/useAuthForm.ts:173:      toast.error(t.auth.passwordRequirements);
src/hooks/useAuthForm.ts:184:        toast.error(error.message);
src/hooks/useAuthForm.ts:198:      toast.error(t.messages.somethingWentWrong);
src/hooks/useAuthForm.ts:206:      toast.error(t.messages.pleaseEnterEmail);
src/hooks/useAuthForm.ts:215:        toast.error(error.message);
src/hooks/useAuthForm.ts:218:      toast.success(t.auth.passwordResetSent);
src/hooks/useAuthForm.ts:220:      toast.error(t.messages.somethingWentWrong);
src/components/MenuFeedback.tsx:144:          if (!res.ok) toast.error(t.messages.somethingWentWrong);
src/components/MenuFeedback.tsx:158:      toast.success(t.feedback.thankYou);
src/components/MenuFeedback.tsx:161:      toast.error(t.messages.somethingWentWrong);
src/hooks/useAdminExport.ts:181:              toast.success(t.messages.exportCompleted);
src/hooks/useAdminExport.ts:211:        toast.success(t.messages.exportCompleted);
src/hooks/useAdminExport.ts:215:        toast.error(t.messages.failedToExportPdf);
src/hooks/use-toast.ts:137:function toast({ ...props }: Toast) {
src/components/FeedbackModal.tsx:60:      toast.error(t.feedback.pleaseEnterMessage);
src/components/FeedbackModal.tsx:72:        toast.error(t.messages.somethingWentWrong);
src/components/FeedbackModal.tsx:93:      toast.error(t.messages.somethingWentWrong);
src/components/ExportPdfDialog.tsx:250:          toast.error(t.exportFailures.recipesUnavailable);
src/components/AppHeader.tsx:58:      toast.info(t.navigation.createAccountToViewMenus, {
src/components/admin/AdminLayout.tsx:87:    toast.success(copy.signedOut);
src/components/UserDropdown.tsx:35:    toast.success(t.messages.signedOut);
src/components/menu/PurchaseReceiptLink.tsx:25:      toast.error(t.purchasedMenus.receiptFailed);
src/components/menu/PurchaseReceiptLink.tsx:44:      toast.error(t.purchasedMenus.receiptFailed);
src/components/ShareMenuPopover.tsx:107:      toast.success(t.messages.linkCopied);
src/components/ShareMenuPopover.tsx:110:      toast.error(t.messages.failedToCopyLink);
src/components/ShareMenuPopover.tsx:121:      toast.success(t.messages.summaryCopied);
src/components/ShareMenuPopover.tsx:124:      toast.error(t.messages.failedToCopySummary);
src/components/account/DeleteAccountSection.tsx:116:          toast.error(t.deleteAccount.menuDeletionFailed);
src/components/account/DeleteAccountSection.tsx:131:      toast.error(t.deleteAccount.deletionFailed);
src/components/account/ProfileAvatarUpload.tsx:60:      toast.success(t.account?.pictureUpdated || "Profile picture updated");
src/components/account/ProfileAvatarUpload.tsx:63:      toast.error(t.account?.uploadFailed || "Failed to upload profile picture");
```

## Phase 3 fallback baseline

LanguageContext.tsx:45–89 resolves selected locale → English → dotted key. Missing Chinese equipment strings therefore displayed English, not a fabricated Chinese translation. Baseline: 124 English equipment keys, 42 Chinese, 82 missing; admin bundles already key-parallel. Two empty eligible reasons are non-rendered branch sentinels; replace them with localized eligible labels to make every resource string nonempty.
