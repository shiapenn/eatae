/**
 * ## Modification Guide
 * Page-specific skeletons built from the SAME layout constants as the loaded pages
 * (src/components/layout/pageLayouts.ts). If a page layout changes, change the constant,
 * not this file. Text comes from lazy locales.
 */
import { useLanguage } from "@/i18n/LanguageContext";
import { ADMIN, LIBRARY, MENU_VIEW } from "@/components/layout/pageLayouts";
import {
  Skeleton,
  SkeletonButton,
  SkeletonCard,
  SkeletonHeading,
  SkeletonLine,
} from "@/components/ui/skeleton";

/** Menu detail: centred header, meta row, manifesto band, dish entries — unboxed. */
export function MenuDetailSkeleton({ dishes = 4 }: { dishes?: number }) {
  const { t } = useLanguage();
  return (
    <div
      role="status"
      aria-label={t.common.loading}
      data-page-skeleton="menu"
      className={MENU_VIEW.section}
    >
      <div className={MENU_VIEW.container}>
        <header data-skeleton-slot="header" className={MENU_VIEW.header}>
          <Skeleton className="mx-auto mb-3 sm:mb-4 h-4 w-28" />
          <SkeletonHeading className="mx-auto mb-2 sm:mb-3 h-9 sm:h-12 md:h-14 lg:h-16 w-3/4" />
          <Skeleton className="mx-auto h-6 w-10" />
        </header>
        <div data-skeleton-slot="meta" className={MENU_VIEW.meta}>
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-28" />
        </div>
        <div data-skeleton-slot="manifesto" className={MENU_VIEW.manifestoWrap}>
          <div className={MENU_VIEW.manifesto}>
            <SkeletonLine className="mx-auto mb-2 h-6 w-5/6" />
            <SkeletonLine className="mx-auto mb-2 h-6 w-4/6" />
            <SkeletonLine className="mx-auto h-6 w-3/6" />
          </div>
        </div>
        <div data-skeleton-slot="dishes" className={MENU_VIEW.dishList}>
          {Array.from({ length: dishes }, (_, i) => (
            <div key={i} className={MENU_VIEW.dishBody}>
              <div className="mb-2 sm:mb-3 flex justify-between gap-4">
                <SkeletonHeading className="h-7 sm:h-8 w-2/3" />
                <Skeleton className="h-7 w-16" />
              </div>
              <SkeletonLine className="mb-2" />
              <SkeletonLine className="w-3/4" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Menu Library list: same grid and card surface as loaded cards. */
export function MenuGridSkeleton({ cards = 3 }: { cards?: number }) {
  const { t } = useLanguage();
  return (
    <div
      role="status"
      aria-label={t.common.loading}
      data-page-skeleton="library"
      className={LIBRARY.grid}
    >
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} data-skeleton-slot="card" className={LIBRARY.card}>
          <div className="flex flex-col gap-2 sm:gap-4">
            <SkeletonHeading className="h-6 sm:h-7 w-1/2" />
            <div className="flex gap-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-16" />
            </div>
            <div className="flex items-center justify-between pt-2 sm:pt-3 border-t border-stone/10">
              <SkeletonButton className="h-8 w-20" />
              <Skeleton className="h-4 w-24" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Admin toolkit: stats row plus a card. */
export function AdminToolkitSkeleton() {
  const { t } = useLanguage();
  return (
    <div
      role="status"
      aria-label={t.common.loading}
      data-page-skeleton="admin-toolkit"
      className={ADMIN.stack}
    >
      <div className={ADMIN.statsGrid}>
        {Array.from({ length: 4 }, (_, i) => (
          <SkeletonCard key={i}>
            <SkeletonLine className="w-1/2" />
            <SkeletonHeading className="w-1/3" />
          </SkeletonCard>
        ))}
      </div>
      <SkeletonCard>
        <SkeletonHeading />
        <SkeletonLine />
        <SkeletonLine className="w-3/4" />
      </SkeletonCard>
    </div>
  );
}

/** Admin table: header row plus body rows inside the shared table frame. */
export function AdminTableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  const { t } = useLanguage();
  return (
    <div
      role="status"
      aria-label={t.common.loading}
      data-page-skeleton="admin-table"
      className={ADMIN.table}
    >
      {Array.from({ length: rows + 1 }, (_, r) => (
        <div key={r} className="flex gap-4 border-b border-border p-3 last:border-b-0">
          {Array.from({ length: columns }, (_, c) => (
            <SkeletonLine key={c} className={r === 0 ? "h-3 flex-1" : "flex-1"} />
          ))}
        </div>
      ))}
    </div>
  );
}
