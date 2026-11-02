/** ## Modification Guide: neutral absence, not live feedback; localized copy/actions come from callers.
 * All card/list/picker empty states share left alignment and token-based spacing here. */
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  title,
  children,
  icon: Icon,
  action,
}: {
  title?: ReactNode;
  children: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div
      data-empty-state
      className="w-full min-w-0 py-4 text-left text-sm text-muted-foreground space-y-2 break-words"
    >
      {Icon && <Icon aria-hidden className="h-5 w-5" />}
      {title && <div className="font-medium">{title}</div>}
      <div className="leading-relaxed">{children}</div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
