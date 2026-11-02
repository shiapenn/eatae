/** ## Modification Guide: shared page skeleton/error slots; layout sizes are semantic presets.
 * All page shells stay mounted. Text comes from lazy locales; reduced motion disables pulsing. */
import type { ReactNode } from "react";
import { MenuDetailSkeleton, MenuGridSkeleton } from "@/components/skeletons/LayoutSkeletons";
import { useLanguage } from "@/i18n/LanguageContext";
import { Skeleton } from "@/components/ui/skeleton";
import { Notification } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RotateCcw, CircleAlert, type LucideIcon } from "lucide-react";
import { AccountSection, AccountHeading } from "@/components/account/AccountLayout";
import { fillCopy } from "@/lib/localeFormat";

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
  if (layout === "library") return <MenuGridSkeleton />;
  if (layout === "menu") return <MenuDetailSkeleton />;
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
  failed = false,
  onRetry,
  reference,
}: {
  pending: boolean;
  layout: PageLayout;
  children: ReactNode;
  failed?: boolean;
  onRetry?: () => void;
  reference?: string | null;
}) {
  return pending ? (
    <PageSkeleton layout={layout} />
  ) : failed ? (
    <PageFailure onRetry={onRetry} reference={reference} />
  ) : (
    <>{children}</>
  );
}

export function PageFailure({
  onRetry,
  reference,
  title,
}: {
  onRetry?: () => void;
  reference?: string | null;
  title?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <Notification
      variant="error"
      data-page-error
      title={title ?? t.messages.somethingWentWrong}
      actions={
        onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RotateCcw aria-hidden />
            {t.common.retry}
          </Button>
        )
      }
    >
      <p>{t.billing.errors.generic}</p>
      {reference && /^[A-Z0-9-]{8,24}$/.test(reference) && (
        <p>{fillCopy(t.checkoutReturn.reference, { id: reference })}</p>
      )}
    </Notification>
  );
}

export function PageCardError({
  title,
  icon = CircleAlert,
  onRetry,
  reference,
  inline = false,
}: {
  title?: string;
  icon?: LucideIcon;
  onRetry: () => void;
  reference?: string | null;
  inline?: boolean;
}) {
  const { t } = useLanguage();
  if (inline) return <PageFailure onRetry={onRetry} reference={reference} />;
  return (
    <AccountSection>
      <AccountHeading icon={icon}>{title ?? t.messages.somethingWentWrong}</AccountHeading>
      <PageFailure onRetry={onRetry} reference={reference} />
    </AccountSection>
  );
}
