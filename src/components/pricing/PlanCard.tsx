// Presentational plan card used by ChangePlanModal to render either the
// current plan or the target plan. Kept dumb on purpose — all i18n and
// pricing decisions are made by the parent.
//
// ## Modification Guide
// - Visual tweaks (spacing, borders, typography) live here.
// - To change the bullet/value-prop rendering, update `valueProps` mapping.
// - This component does not know about plan transition logic; it only renders
//   the data passed to it.

import type { ReactNode } from "react";

interface PlanCardProps {
  /** Small uppercase label above the plan name (e.g. "CURRENT PLAN"). */
  label: string;
  /** Display name of the plan (e.g. "Home Chef"). */
  planName: string;
  /** Price string (e.g. "$79"). Pass empty/undefined to hide the price block. */
  price?: string;
  /** Price unit label (e.g. "/year"). Only rendered if `price` is shown. */
  priceLabel?: string;
  /** Optional value-prop bullets rendered under the price row. */
  valueProps?: string[];
  /** Optional override for the container background tone. */
  tone?: "muted" | "subtle";
  /** Optional extra content rendered after the bullets. */
  children?: ReactNode;
}

export function PlanCard({
  label,
  planName,
  price,
  priceLabel,
  valueProps,
  tone = "muted",
  children,
}: PlanCardProps) {
  const bgClass = tone === "muted" ? "bg-muted/20" : "bg-muted/10";

  return (
    <div className={`rounded-lg border border-border/50 ${bgClass} p-3 sm:p-4`}>
      <p className="text-[10px] sm:text-xs text-stone uppercase tracking-widest mb-2 font-medium">
        {label}
      </p>
      <div
        className={`flex items-baseline justify-between ${valueProps?.length ? "mb-3 sm:mb-4" : ""}`}
      >
        <span className="font-serif text-base sm:text-lg text-charcoal">{planName}</span>
        {price && (
          <div className="flex items-baseline">
            <span className="font-serif text-xl sm:text-2xl tabular-nums text-charcoal">
              {price}
            </span>
            {priceLabel && <span className="text-stone text-xs sm:text-sm">{priceLabel}</span>}
          </div>
        )}
      </div>
      {valueProps && valueProps.length > 0 && (
        <ul className="space-y-1 sm:space-y-1.5">
          {valueProps.map((prop, idx) => (
            <li key={idx} className="flex items-center gap-2 text-xs sm:text-sm text-primary">
              <span className="text-primary">•</span>
              <span>{prop}</span>
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}
