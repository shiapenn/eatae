import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { X, Info, CircleCheck, TriangleAlert, CircleAlert } from "lucide-react";

const alertVariants = cva(
  "relative w-full rounded-lg border p-4 text-foreground [&>svg~*]:pl-7 [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-background text-foreground",
        info: "bg-muted/40 border-border [&>svg]:text-foreground",
        success: "bg-success-subtle border-success/30 [&>svg]:text-success",
        warning: "bg-warning-subtle/40 border-warning/40 [&>svg]:text-warning",
        error: "bg-destructive/5 border-destructive/30 [&>svg]:text-destructive",
        destructive:
          "border-destructive/50 text-destructive dark:border-destructive [&>svg]:text-destructive",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div
    ref={ref}
    role={variant === "error" || variant === "destructive" ? "alert" : "status"}
    className={cn(alertVariants({ variant }), className)}
    {...props}
  />
));
Alert.displayName = "Alert";

const AlertTitle = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h5 ref={ref} className={cn("mb-1 text-sm font-medium leading-normal", className)} {...props} />
  )
);
AlertTitle.displayName = "AlertTitle";

const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("text-sm leading-relaxed [&_p]:leading-relaxed", className)}
    {...props}
  />
));
AlertDescription.displayName = "AlertDescription";

/** Nested so Alert's svg-sibling padding cannot shift the centered icon inside its button. */
function AlertDismiss({ label, onDismiss }: { label: string; onDismiss: () => void }) {
  return (
    <div className="absolute right-4 top-4 !p-0 !translate-y-0">
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        onClick={onDismiss}
        className="h-11 w-11 sm:h-8 sm:w-8 p-0 hover:bg-gold/10 focus-visible:bg-gold/10 focus-visible:ring-gold"
      >
        <X aria-hidden className="h-4 w-4 shrink-0" />
      </Button>
    </div>
  );
}

export { Alert, AlertTitle, AlertDescription, AlertDismiss };

/** ## Modification Guide: all inline feedback uses this wrapper; copy is supplied from locales.
 * Layout, severity, icon, typography, dismissal and live-region roles stay centralized here. */
export type NotificationVariant = "info" | "success" | "warning" | "error";
const notificationIcons = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
};
export function Notification({
  variant = "info",
  title,
  children,
  actions,
  dismissLabel,
  onDismiss,
  ...props
}: Omit<React.HTMLAttributes<HTMLDivElement>, "className" | "title" | "role"> & {
  variant?: NotificationVariant;
  title?: React.ReactNode;
  actions?: React.ReactNode;
  dismissLabel?: string;
  onDismiss?: () => void;
}) {
  const Icon = notificationIcons[variant];
  return (
    <Alert
      variant={variant}
      className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 [&>svg]:static [&>svg~*]:pl-0"
      aria-live={variant === "error" ? "assertive" : "polite"}
      data-notification={variant}
      {...props}
    >
      <Icon aria-hidden className={onDismiss ? "mt-3 sm:mt-1.5" : undefined} />
      <div className={onDismiss ? "pr-14 sm:pr-10" : undefined}>
        {title &&
          (onDismiss ? (
            <div className="min-h-11 sm:min-h-8 flex items-center">
              <AlertTitle>{title}</AlertTitle>
            </div>
          ) : (
            <AlertTitle>{title}</AlertTitle>
          ))}
        {children && <AlertDescription>{children}</AlertDescription>}
        {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
      </div>
      {onDismiss && dismissLabel && <AlertDismiss label={dismissLabel} onDismiss={onDismiss} />}
    </Alert>
  );
}
