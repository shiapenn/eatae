# Platform notification standard

Use `Notification` from the shared alert primitive for info, success, warning and error messages. It owns icons, typography, spacing, borders, radius, backgrounds and optional dismissal; feature code supplies localized content and actions, never visual overrides. Info/success use polite status announcements; warning/error use alert semantics. Action labels come from lazy locale resources. Toasts inherit the same semantic tokens and typography through Sonner; confirmations retain shared Dialog/AlertDialog focus management and matching primitives.

A shared page-data outage gets one page-level Retry. Independent failures remain in their titled/icon card; optional notice failures are logged and omitted. One quiet 250ms retry precedes visible failure; Retry refreshes failed resources only. Loaded account cards fit content; only skeletons approximate height. Authentication notices sit directly below Email and return focus there after flow switches.

Offer/pricing selectors are framed tools, not notifications; they retain their controls. Tooltips and form hints retain their accessible primitives. Source guards reject raw Alerts/ad hoc error wrappers, literal notification/toast copy and notification styling overrides. Tests cover locale/focus, failure grouping, silent notices, retries and recovery fencing.

## Source inventory

## Notice vs empty state

Absence of content/results is not feedback: use `EmptyState` from `src/components/EmptyState.tsx`, never Notification/Alert or a notice-like box. It owns left alignment in every card/list/table/picker, muted body/icon tokens, spacing and wrapping; no default icon, border/background, role or live region. Optional title, small muted icon and one real action are allowed; use lazy EN/ZH sentence-case copy. Only explain a next step where the action already exists. Errors/unavailable services, warnings, subscription-ended and sign-in notices remain Notification; do not show an empty state while loading or after a failed read. The AST guard rejects empty locale references inside Alerts/Notifications, including import and variable aliases.

Audit: migrated eight existing empty presentations (five info notifications, the missing-menu info notification, the feedback table cell and the missing-page wrapper), aligned the unused CommandEmpty primitive, and filled three previously silent admin empty branches. Current source has 12 EmptyState consumers (11 active sites + unused CommandEmpty) and 28 genuine Notification sites (27 retained, plus the admin purchase read error separated from absence). Settings/Billing refund sections intentionally remain absent when there are no records, not extra cards. Location/seasonal pickers omit unavailable suggestions/options and had no empty-message box; no features added.

| File                                            | Empty-state EN text (ZH equivalent in locale resources)                                         |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| src/pages/AccountPurchasedMenus.tsx             | No active purchased menus yet.; No deleted purchased menus.                                     |
| src/pages/MenuLibrary.tsx                       | Your menu collection is empty; Create your first menu to start your collection.                 |
| src/pages/MenuView.tsx                          | Menu not found; This menu may have been deleted or the link is invalid.                         |
| src/pages/NotFound.tsx                          | Page not found; This page does not exist or the link is invalid.                                |
| src/pages/admin/toolkits/Purchases.tsx          | No purchases recorded yet.; No matching results.                                                |
| src/pages/admin/toolkits/Monetization.tsx       | No settings changes yet.; No settings yet.; No matching results.                                |
| src/pages/admin/toolkits/MenuFeedbackReview.tsx | No menu feedback yet.; No matching results. (previously reused “Your menu collection is empty”) |
| src/pages/admin/toolkits/Options.tsx            | No options yet.; No matching results.; No option policy changes yet. (previously silent)        |
| src/components/ui/command.tsx                   | Localized caller content; currently unused.                                                     |

Purchased refund facts: read-only Cloud row “Frost and Hearth” is refunded, paid USD 299 cents, refund amount NULL, updated November 1 05:40:24 UTC. Amount-column migration 0027 has repository SHA256 `4fab987a90c49ffae8453ea9cca1d1886f483b5515071ab578d55d80ead77ed9`, matching Cloud journal entry 28 applied November 1 11:06:57 UTC: this refund predates amount tracking. The live purchase schema has no refund timestamp. Never call created_at/updated_at a refund date or backfill guesses. UI renders finite stored refund cents (including zero) and an explicit valid refund timestamp if supplied, independently; current joined transport deliberately cannot supply a date. Tests cover stored/missing/malformed/disputed values and both locales. No schema/backend/data changes authorized or made.

## Original notification inventory (historical, before empty-state separation)

Counts are source call sites, not simultaneous rendered messages. Empty-state/hint counts are identifier/primitive matches, not runtime coverage. Standalone notices/banners/errors share Notification; toast/dialog counts include their shared primitive consumers. This table records every matching location outside primitive definitions and tests.

Original totals: Toasts: 118, Notifications: 33 (six were empty presentations), Dialogs: 32, Empty-state primitive: 0, Hints: 6. Current totals are above; the original “empty states: 0” counted primitives, not actual empty messages.

| Location                                                         | Toasts | Notifications | Dialogs | Empty states | Hints |
| ---------------------------------------------------------------- | -----: | ------------: | ------: | -----------: | ----: |
| src/App.tsx                                                      |      0 |             1 |       0 |            0 |     0 |
| src/components/AppHeader.tsx                                     |      1 |             0 |       0 |            0 |     0 |
| src/components/AuthModal.tsx                                     |      0 |             0 |       1 |            0 |     0 |
| src/components/EquipmentAccordion.tsx                            |      0 |             0 |       0 |            0 |     1 |
| src/components/ExportPdfDialog.tsx                               |      1 |             0 |       1 |            0 |     0 |
| src/components/FeedbackModal.tsx                                 |      3 |             0 |       1 |            0 |     0 |
| src/components/LocationInput.tsx                                 |      0 |             0 |       1 |            0 |     0 |
| src/components/MenuFeedback.tsx                                  |      3 |             0 |       0 |            0 |     0 |
| src/components/PageDataBoundary.tsx                              |      0 |             1 |       0 |            0 |     0 |
| src/components/PageFlipIndicator.tsx                             |      0 |             0 |       0 |            0 |     1 |
| src/components/PreferencesAccordion.tsx                          |      0 |             1 |       0 |            0 |     0 |
| src/components/RecipeModal.tsx                                   |      0 |             1 |       0 |            0 |     0 |
| src/components/SeasonalAtmosphereSelector.tsx                    |      0 |             0 |       0 |            0 |     2 |
| src/components/ShareMenuPopover.tsx                              |      4 |             0 |       0 |            0 |     1 |
| src/components/UpgradeTriggerModal.tsx                           |      0 |             0 |       2 |            0 |     0 |
| src/components/UserDropdown.tsx                                  |      1 |             0 |       0 |            0 |     0 |
| src/components/account/AvatarCropDialog.tsx                      |      0 |             0 |       1 |            0 |     0 |
| src/components/account/DeleteAccountSection.tsx                  |      2 |             0 |       0 |            0 |     1 |
| src/components/account/DeleteConfirmDialog.tsx                   |      0 |             0 |       1 |            0 |     0 |
| src/components/account/DeleteFeedbackDialog.tsx                  |      0 |             0 |       1 |            0 |     0 |
| src/components/account/ProfileAvatarUpload.tsx                   |      2 |             0 |       0 |            0 |     0 |
| src/components/admin/AdminExportDialog.tsx                       |      0 |             0 |       1 |            0 |     0 |
| src/components/admin/AdminLayout.tsx                             |      1 |             0 |       0 |            0 |     0 |
| src/components/auth/AuthEmailNotice.tsx                          |      0 |             1 |       0 |            0 |     0 |
| src/components/auth/CheckEmailView.tsx                           |      0 |             1 |       1 |            0 |     0 |
| src/components/legal/AgeVerificationGate.tsx                     |      0 |             1 |       1 |            0 |     0 |
| src/components/legal/LegalModal.tsx                              |      0 |             0 |       1 |            0 |     0 |
| src/components/legal/RecipeSafetyBanner.tsx                      |      0 |             1 |       0 |            0 |     0 |
| src/components/menu/DeleteMenuDialog.tsx                         |      0 |             0 |       1 |            0 |     0 |
| src/components/menu/PermanentDeleteMenuDialog.tsx                |      0 |             0 |       1 |            0 |     0 |
| src/components/menu/PurchaseReceiptLink.tsx                      |      2 |             0 |       0 |            0 |     0 |
| src/components/pricing/CancellationModal.tsx                     |      0 |             3 |       1 |            0 |     0 |
| src/components/pricing/ChangePlanModal.tsx                       |      0 |             1 |       1 |            0 |     0 |
| src/components/pricing/PaywallModal.tsx                          |      0 |             0 |       4 |            0 |     0 |
| src/components/pricing/PricingSection.tsx                        |      0 |             2 |       0 |            0 |     0 |
| src/components/pricing/UpgradeModal.tsx                          |      0 |             1 |       1 |            0 |     0 |
| src/hooks/use-toast.ts                                           |      1 |             0 |       0 |            0 |     0 |
| src/hooks/useAdminExport.ts                                      |      3 |             0 |       0 |            0 |     0 |
| src/hooks/useAuthForm.ts                                         |     15 |             0 |       0 |            0 |     0 |
| src/hooks/useMenuOutputActions.ts                                |      9 |             0 |       0 |            0 |     0 |
| src/hooks/useStripeSubscription.ts                               |     12 |             0 |       0 |            0 |     0 |
| src/pages/AccountBilling.tsx                                     |      0 |             3 |       0 |            0 |     0 |
| src/pages/AccountPurchasedMenus.tsx                              |      4 |             2 |       0 |            0 |     0 |
| src/pages/AccountSettings.tsx                                    |      8 |             0 |       0 |            0 |     0 |
| src/pages/CheckoutReturn.tsx                                     |      0 |             1 |       0 |            0 |     0 |
| src/pages/Index.tsx                                              |      3 |             1 |       0 |            0 |     0 |
| src/pages/MenuLibrary.tsx                                        |      3 |             1 |       0 |            0 |     0 |
| src/pages/MenuView.tsx                                           |      3 |             2 |       1 |            0 |     0 |
| src/pages/Pricing.tsx                                            |      2 |             0 |       0 |            0 |     0 |
| src/pages/admin/toolkits/Exports.tsx                             |      0 |             1 |       0 |            0 |     0 |
| src/pages/admin/toolkits/MenuDishReview.tsx                      |      1 |             1 |       0 |            0 |     0 |
| src/pages/admin/toolkits/MenuFeedbackReview.tsx                  |      0 |             1 |       0 |            0 |     0 |
| src/pages/admin/toolkits/Monetization.tsx                        |      2 |             3 |       1 |            0 |     0 |
| src/pages/admin/toolkits/Options.tsx                             |      9 |             0 |       3 |            0 |     0 |
| src/pages/admin/toolkits/Purchases.tsx                           |      0 |             1 |       0 |            0 |     0 |
| src/pages/admin/toolkits/components/EntitlementsAndLimitsTab.tsx |      3 |             0 |       1 |            0 |     0 |
| src/pages/admin/toolkits/components/OffersAndPricesTab.tsx       |     11 |             1 |       2 |            0 |     0 |
| src/pages/admin/toolkits/components/TriggersAndCopyTab.tsx       |      9 |             0 |       2 |            0 |     0 |
