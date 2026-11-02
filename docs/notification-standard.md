# Platform notification standard

Use `Notification` from the shared alert primitive for info, success, warning and error messages. It owns icons, typography, spacing, borders, radius, backgrounds and optional dismissal; feature code supplies localized content and actions, never visual overrides. Info/success use polite status announcements; warning/error use alert semantics. Action labels come from lazy locale resources. Toasts inherit the same semantic tokens and typography through Sonner; confirmations retain shared Dialog/AlertDialog focus management and matching primitives.

A shared page-data outage gets one page-level Retry. Independent failures remain in their titled/icon card; optional notice failures are logged and omitted. One quiet 250ms retry precedes visible failure; Retry refreshes failed resources only. Loaded account cards fit content; only skeletons approximate height. Authentication notices sit directly below Email and return focus there after flow switches.

Offer/pricing selectors are framed tools, not notifications; they retain their controls. Tooltips and form hints retain their accessible primitives. Source guards reject raw Alerts/ad hoc error wrappers, literal notification/toast copy and notification styling overrides. Tests cover locale/focus, failure grouping, silent notices, retries and recovery fencing.

## Source inventory

Counts are source call sites, not simultaneous rendered messages. Empty-state/hint counts are identifier/primitive matches, not runtime coverage. Standalone notices/banners/errors share Notification; toast/dialog counts include their shared primitive consumers. This table records every matching location outside primitive definitions and tests.

Totals: Toasts: 118, Notifications: 33, Dialogs: 32, Empty states: 0, Hints: 6.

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
