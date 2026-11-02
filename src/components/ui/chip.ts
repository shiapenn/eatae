/**
 * ## Modification Guide
 * Shared token-based chip/toggle styles for every raw <button> chip (cuisine, equipment,
 * language, atmosphere, feedback category). Border never changes on hover/focus/active;
 * hover feedback is a fill change only. Change tokens here, never per call site.
 */
import { cva } from "class-variance-authority";

export const chipVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-control duration-fast ease-standard motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40",
  {
    variants: {
      selected: {
        true: "border-charcoal bg-charcoal text-ivory",
        false: "border-input bg-ivory text-charcoal hover:bg-muted disabled:hover:bg-ivory",
      },
      dashed: { true: "border-dashed bg-transparent text-stone hover:text-charcoal", false: "" },
    },
    defaultVariants: { selected: false, dashed: false },
  }
);

/** Rectangular option tile (export template/size pickers, feedback category). */
export const optionTileVariants = cva(
  "rounded-lg border text-left transition-control duration-fast ease-standard motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
  {
    variants: {
      selected: {
        true: "border-gold bg-gold/5 ring-2 ring-gold/20",
        false: "border-input bg-background hover:bg-muted/50 active:bg-muted/50",
      },
    },
    defaultVariants: { selected: false },
  }
);
