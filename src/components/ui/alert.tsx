import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

const alertVariants = cva(
  "relative w-full rounded-lg border p-4 [&>svg~*]:pl-7 [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:text-foreground",
  {
    variants: {
      variant: {
        default: "bg-background text-foreground",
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
  <div ref={ref} role="alert" className={cn(alertVariants({ variant }), className)} {...props} />
));
Alert.displayName = "Alert";

const AlertTitle = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h5
      ref={ref}
      className={cn("mb-1 font-medium leading-none tracking-tight", className)}
      {...props}
    />
  )
);
AlertTitle.displayName = "AlertTitle";

const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("text-sm [&_p]:leading-relaxed", className)} {...props} />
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
        className="h-11 w-11 sm:h-8 sm:w-8 -mt-2 sm:-mt-1.5 p-0 hover:bg-gold/10 focus-visible:bg-gold/10 focus-visible:ring-gold"
      >
        <X aria-hidden className="h-4 w-4 shrink-0" />
      </Button>
    </div>
  );
}

export { Alert, AlertTitle, AlertDescription, AlertDismiss };
