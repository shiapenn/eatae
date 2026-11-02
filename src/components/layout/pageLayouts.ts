/**
 * ## Modification Guide
 * Single source of layout classes shared by loaded pages AND their skeletons. A skeleton
 * must import its page's constants from here, so container width, grid columns and
 * heading alignment cannot drift (guarded by skeletonLayoutParity.test.tsx).
 * Design tweak: change a class string here; both the page and its skeleton follow.
 */

/** Menu detail (MenuOutput) — unboxed editorial layout. */
export const MENU_VIEW = {
  page: "flex-1 flex flex-col pt-16",
  section: "min-h-screen min-h-screen-dvh py-12 sm:py-20 px-4 sm:px-6",
  container: "max-w-4xl mx-auto",
  header: "text-center mb-10 sm:mb-16",
  meta: "text-center mb-6 flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground",
  manifestoWrap: "text-center mb-12 sm:mb-20",
  manifesto: "border-t border-b border-stone/20 py-8 sm:py-12 px-4 sm:px-8",
  dishList: "space-y-8 sm:space-y-12 mb-12 sm:mb-20",
  dishBody: "pl-0 sm:pl-8 md:pl-0",
} as const;

/** Menu Library list. */
export const LIBRARY = {
  grid: "grid gap-3 sm:gap-4",
  card: "group bg-card rounded-lg border border-stone/10 p-3 sm:p-6 relative",
} as const;

/** Admin toolkit pages. */
export const ADMIN = {
  stack: "space-y-6",
  statsGrid: "grid gap-4 sm:grid-cols-2 lg:grid-cols-4",
  table: "rounded-md border border-border",
} as const;
