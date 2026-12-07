/** ## Modification Guide: neutral absence, not live feedback; localized copy/actions come from callers.
 * Card/list/picker empty states default to left alignment and token-based spacing here;
 * full-page empty states (e.g. My Menus) may pass align="center". */
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  title,
  children,
  icon: Icon,
  action,
  align = "left",
}: {
  title?: ReactNode;
  children: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  align?: "left" | "center";
}) {
  const centered = align === "center";
  return (
    <div
      data-empty-state
      className={cn(
        "w-full min-w-0 py-4 text-sm text-muted-foreground break-words",
        centered
          ? "flex flex-col items-center text-center max-w-md mx-auto space-y-3"
          : "text-left space-y-2"
      )}
    >
      {Icon && (
        <Icon aria-hidden className={centered ? "h-8 w-8 text-muted-foreground" : "h-5 w-5"} />
      )}
      {title && (
        <div className={centered ? "font-medium text-base text-charcoal" : "font-medium"}>
          {title}
        </div>
      )}
      <div className="leading-relaxed">{children}</div>
      {action && <div className={centered ? "pt-2" : "pt-1"}>{action}</div>}
    </div>
  );
}
