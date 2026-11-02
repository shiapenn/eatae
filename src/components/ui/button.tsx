import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const buttonVariants = cva(
  "inline-flex min-h-8 min-w-8 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:text-caption disabled:bg-muted [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-hero text-hero-foreground font-serif text-base tracking-wide hover:bg-hero/90 hover:scale-lift active:scale-[0.98]",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90 active:scale-press disabled:bg-destructive/30 disabled:text-destructive-foreground/70",
        outline:
          "border border-input bg-background hover:bg-accent hover:text-accent-foreground active:scale-press",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 active:scale-press",
        ghost: "hover:bg-accent hover:text-accent-foreground active:scale-press",
        link: "text-gold-text underline-offset-4 hover:underline",
        // Eatae custom variants
        hero: "bg-hero text-hero-foreground font-serif text-base tracking-wide hover:bg-hero/90 hover:scale-lift active:scale-[0.98]",
        gold: "bg-gold border border-gold text-charcoal font-serif text-base tracking-wide hover:bg-gold/80 hover:scale-lift active:scale-[0.98]",
        minimal:
          "bg-transparent text-charcoal border border-border hover:border-gold hover:text-gold font-serif tracking-wide active:scale-press",
        elegant:
          "bg-ivory text-charcoal border border-stone/30 hover:border-gold hover:shadow-sm font-serif tracking-wide active:scale-press",
        // Unified icon-button (toolbar / action row icons)
        iconAction:
          "rounded-md text-stone hover:text-charcoal hover:bg-stone/10 active:bg-stone/20 disabled:hover:bg-transparent disabled:hover:text-stone",
        // Header / drawer text nav link with animated underline
        navLink:
          "relative h-9 px-2 font-serif text-sm text-stone hover:text-charcoal bg-transparent hover:bg-transparent data-[active=true]:text-charcoal after:absolute after:left-2 after:right-2 after:bottom-1 after:h-px after:bg-gold after:origin-left after:scale-x-0 hover:after:scale-x-100 data-[active=true]:after:scale-x-100 after:transition-transform after:duration-200",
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
