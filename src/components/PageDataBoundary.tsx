/** ## Modification Guide: shared page skeleton/error slots; layout sizes are semantic presets.
 * All page shells stay mounted. Text comes from lazy locales; reduced motion disables pulsing. */
import type { ReactNode } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RotateCcw } from "lucide-react";

export const PAGE_LAYOUTS = {
  billing: ["notice", "plan", "usage", "history"],
  settings: ["profile", "password", "deletion"],
  purchases: ["history", "history", "history"],
  library: ["history", "history", "history"],
  menu: ["menu-header", "menu-body", "history", "history"],
} as const;
type PageLayout = keyof typeof PAGE_LAYOUTS;
const heights = {
  notice: "min-h-32",
  plan: "min-h-52",
  usage: "min-h-56",
  history: "min-h-40",
  profile: "min-h-96",
  password: "min-h-64",
  deletion: "min-h-36",
  "menu-header": "min-h-48",
  "menu-body": "min-h-64",
};

export function PageSkeleton({ layout }: { layout: PageLayout }) {
  const { t } = useLanguage();
  return (
    <div
      role="status"
      aria-label={t.common.loading}
      data-page-skeleton={layout}
      className="space-y-6"
    >
      {PAGE_LAYOUTS[layout].map((slot, index) => (
        <div
          key={index}
          data-skeleton-slot={slot}
          className={`${heights[slot]} border border-border rounded-lg p-4 sm:p-6 space-y-4`}
        >
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

export function PageDataBoundary({
  pending,
  layout,
  children,
}: {
  pending: boolean;
  layout: PageLayout;
  children: ReactNode;
}) {
  return pending ? <PageSkeleton layout={layout} /> : <>{children}</>;
}

export function PageCardError({ title, onRetry }: { title?: string; onRetry: () => void }) {
  const { t } = useLanguage();
  return (
    <Alert variant="destructive" data-page-error className="min-h-32">
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>
        <p>{t.billing.errors.generic}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          <RotateCcw aria-hidden />
          {t.common.retry}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
