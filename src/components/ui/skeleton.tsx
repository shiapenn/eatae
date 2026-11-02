/**
 * ## Modification Guide
 * Token-based skeleton primitives. Pulse is motion-safe only (reduced motion = static).
 * Compose page skeletons from these plus the page's own layout constants
 * (src/components/layout/pageLayouts.ts); never invent a separate container.
 */
import { cn } from "@/lib/utils";

type DivProps = React.HTMLAttributes<HTMLDivElement>;

function Skeleton({ className, ...props }: DivProps) {
  return (
    <div
      aria-hidden
      className={cn("motion-safe:animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  );
}

/** One line of body text. */
const SkeletonLine = ({ className, ...p }: DivProps) => (
  <Skeleton className={cn("h-4 w-full", className)} {...p} />
);
/** Heading block; centre with `mx-auto` when the loaded heading is centred. */
const SkeletonHeading = ({ className, ...p }: DivProps) => (
  <Skeleton className={cn("h-7 w-1/2", className)} {...p} />
);
/** Button-sized block matching the sm button height. */
const SkeletonButton = ({ className, ...p }: DivProps) => (
  <Skeleton className={cn("h-9 w-24", className)} {...p} />
);
const SkeletonAvatar = ({ className, ...p }: DivProps) => (
  <Skeleton className={cn("size-10 rounded-full", className)} {...p} />
);
/** Bordered card surface (account pages); children are other primitives. */
const SkeletonCard = ({ className, children, ...p }: DivProps) => (
  <div
    aria-hidden
    className={cn("rounded-lg border border-border p-4 sm:p-6 space-y-4", className)}
    {...p}
  >
    {children}
  </div>
);

export { Skeleton, SkeletonLine, SkeletonHeading, SkeletonButton, SkeletonAvatar, SkeletonCard };
