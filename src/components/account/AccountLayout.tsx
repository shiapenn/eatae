/** ## Modification Guide: account spacing/typography live here; reuse rather than copying page styles. */
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useNavigate } from "react-router-dom";
import { AppHeader } from "@/components/AppHeader";
import { LegalFooter } from "@/components/legal";
import { Card } from "@/components/ui/card";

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
export function AccountSection({ children }: { children: ReactNode }) {
  return <Card className="border-stone/10 p-4 sm:p-6 space-y-4 shadow-none">{children}</Card>;
}
export function AccountHeading({ children }: { children: ReactNode }) {
  return <h2 className="text-lg font-medium text-charcoal">{children}</h2>;
}
