# Account and menu page loading

`usePageDataGate` is the page-level reveal boundary. Billing, Settings, Purchased Menus,
My Menus and Menu View use the shared `PageDataBoundary` / `PageSkeleton` layout presets.

- Start independent reads together. Cached display reads use the app QueryClient,
  owner-scoped keys, one-minute freshness and one quiet retry after 250ms, within the original deadline; no focus refresh.
- Reveal the page once, in final order, after all reads settle. The entire Billing
  notice, plan, usage and refund history participate. Background reads never restore skeletons.
- Bound secondary reads to three seconds after auth hydration. Billing reconciliation is
  primary, with a separate 15-second budget including read-back; it is never assigned the secondary deadline.
- A shared request failure renders one titled page error and one Retry. Independent failures
  render inside their titled/icon-bearing card. Optional dismissal/notice failures are logged
  and omitted, never rendered as errors. Retry refetches only failed resources and opens a new gate cycle.
- A timed-out transport may still finish, but its rejected query cannot publish late
  data. The gate also locks late resources until explicit retry, preventing inserted notices/history.
- Skeletons share approximate final dimensions. Pulsing respects reduced motion.
  Loaded cards have no skeleton minimum/fixed heights: they fit their content.
  Variable menu content can differ in height at the single reveal; no late automatic insertion follows.
- Opening the account menu prefetches account/list display reads into the same cache.
- Recipe content remains a fresh, request-scoped server authorization on every view;
  it is not prefetched or stored in the display cache. Payment verification and all
  destructive/export actions still obtain fresh server decisions. Portal returns and
  explicit actions force a fresh Stripe-status check.

Card icons belong to `AccountHeading`'s required `icon` slot. Dismissible alerts use
`AlertDismiss`; never place the close icon as a direct SVG sibling of alert text.
The shared Alert title/description own their typography.
