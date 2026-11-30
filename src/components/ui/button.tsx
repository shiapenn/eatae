import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const buttonVariants = cva(
  "inline-flex min-h-8 min-w-8 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-control duration-fast ease-standard motion-reduce:transition-none motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:text-caption disabled:bg-muted [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-hero text-hero-foreground font-serif text-base tracking-wide hover:bg-hero/90 hover:scale-lift active:scale-[0.98]",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90 active:scale-press",
        outline:
          "border border-input bg-background hover:bg-accent hover:text-accent-foreground active:scale-press disabled:data-[loading=true]:bg-background disabled:data-[loading=true]:text-foreground disabled:data-[loading=true]:cursor-wait",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 active:scale-press",
        ghost: "hover:bg-accent hover:text-accent-foreground active:scale-press",
        link: "text-gold-text underline-offset-4 hover:underline",
        // Eatae custom variants
        hero: "bg-hero text-hero-foreground font-serif text-base tracking-wide hover:bg-hero/90 hover:scale-lift active:scale-[0.98] disabled:data-[loading=true]:bg-hero disabled:data-[loading=true]:text-hero-foreground disabled:data-[loading=true]:cursor-wait",
        // Non-clickable plan status indicators (clearly distinct from clickable actions and from each other)
        statusCurrent:
          "border border-gold/60 bg-gold/15 text-gold-text font-serif text-base tracking-wide cursor-default disabled:bg-gold/15 disabled:text-gold-text disabled:border-gold/60",
        statusScheduled:
          "border border-dashed border-stone/40 bg-muted/70 text-caption font-serif text-base tracking-wide cursor-default disabled:bg-muted/70 disabled:text-caption disabled:border-stone/40",
        // Unified icon-button (toolbar / action row icons)
        iconAction:
          "rounded-md text-stone hover:text-charcoal hover:bg-stone/10 active:bg-stone/20 disabled:hover:bg-transparent disabled:hover:text-stone",
        // Header / drawer text nav link with animated underline
        navLink:
          "relative h-9 px-2 font-serif text-sm text-stone hover:text-charcoal bg-transparent hover:bg-transparent data-[active=true]:text-charcoal after:absolute after:left-2 after:right-2 after:bottom-1 after:h-px after:bg-gold after:origin-left after:scale-x-0 hover:after:scale-x-100 data-[active=true]:after:scale-x-100 after:transition-transform after:duration-fast motion-reduce:after:transition-none",
        // Inline secondary text link (footer legal items, language trigger)
        linkMuted:
          "h-auto p-0 font-serif text-xs text-stone hover:text-charcoal underline-offset-4 hover:underline data-[active=true]:text-gold data-[active=true]:font-medium bg-transparent hover:bg-transparent",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-12 rounded-md px-8 py-3 text-base",
        xl: "h-14 rounded-md px-10 py-4 text-lg",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(
          buttonVariants({
            variant,
            size,
            className,
          })
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
export { Button, buttonVariants };
