/** ## Modification Guide: account spacing/typography live here; reuse rather than copying page styles. */
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { AppHeader } from "@/components/AppHeader";
import { LegalFooter } from "@/components/legal";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export function AccountLayout({
  user,
  title,
  children,
}: {
  user: User | null;
  title: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
      <AppHeader
        user={user}
        onCreateNew={() => navigate("/", { state: { startInput: true } })}
        showCreateButton
        showAuthButtons={false}
      />
      <div className="flex-1 pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-lg mx-auto">
          <h1 className="text-2xl sm:text-3xl font-serif text-charcoal mb-6 sm:mb-8">{title}</h1>
          {children}
        </div>
      </div>
      <LegalFooter />
    </main>
  );
}
export function AccountSection({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("border-stone/10 p-4 sm:p-6 space-y-4 shadow-none", className)}>
      {children}
    </Card>
  );
}
/**
 * The only card-title style on the account pages (Billing, Purchased Menus, Account Settings).
 * Convention: sentence case, written that way in the locale files; `normal-case` keeps any
 * inherited text-transform from changing it. `size="sm"` is for sub-panels inside a card.
 */
export function AccountHeading({
  children,
  size = "md",
  icon: Icon,
}: {
  children: ReactNode;
  size?: "md" | "sm";
  icon: LucideIcon;
}) {
  return (
    <h2
      data-card-title
      className={
        size === "sm"
          ? "text-sm font-medium normal-case text-charcoal flex items-center gap-2"
          : "text-lg font-medium normal-case text-charcoal flex items-center gap-2"
      }
    >
      <Icon
        aria-hidden
        className={size === "sm" ? "h-4 w-4 shrink-0 text-gold" : "h-5 w-5 shrink-0 text-gold"}
      />
      {children}
    </h2>
  );
}
