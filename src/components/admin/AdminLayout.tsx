/**
 * Admin Portal Layout
 *
 * ## Modification Guide
 * - **Add New Toolkit**: Add item to TOOLKIT_ITEMS array
 * - **Change Branding**: Update the header section
 * - **Add Sidebar Sections**: Create new nav sections with headers
 */

import { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import {
  FileText,
  MessageSquare,
  ChevronLeft,
  LogOut,
  Menu,
  Settings2,
  SlidersHorizontal,
  CreditCard,
  FileDown,
  BarChart3,
} from "lucide-react";
import { cn } from "@/lib/utils";
import logo from "@/assets/logo.png";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";

// Toolkit navigation items - add new tools here
const TOOLKIT_ITEMS = [
  {
    id: "menu-dish-review",
    label: "dishReview",
    path: "/admin/toolkits/menu-dish-review",
    icon: FileText,
  },
  {
    id: "menu-feedback",
    label: "feedbackReview",
    path: "/admin/toolkits/menu-feedback",
    icon: MessageSquare,
  },
  {
    id: "monetization",
    label: "monetization",
    path: "/admin/toolkits/monetization",
    icon: Settings2,
  },
  {
    id: "options",
    label: "optionsToolkit",
    path: "/admin/toolkits/options",
    icon: SlidersHorizontal,
  },
  {
    id: "purchases",
    label: "purchasesToolkit",
    path: "/admin/toolkits/purchases",
    icon: CreditCard,
  },
  {
    id: "exports",
    label: "exportsToolkit",
    path: "/admin/toolkits/exports",
    icon: FileDown,
  },
  {
    id: "feedback-quality",
    label: "feedbackQualityToolkit",
    path: "/admin/toolkits/feedback-quality",
    icon: BarChart3,
  },
] as const;

interface AdminLayoutProps {
  children: ReactNode;
  title: string;
}

export function AdminLayout({ children, title }: AdminLayoutProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const copy = useAdminLanguage();
  if (!copy) return null;

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    toast.success(copy.signedOut);
    navigate("/");
  };

  const Sidebar = ({ onNavigate }: { onNavigate?: () => void }) => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <img src={logo} alt="Eatae" className="h-6 w-auto" />
          <span className="font-serif text-lg text-foreground">{copy.admin}</span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">
          {copy.toolkits}
        </p>
        {TOOLKIT_ITEMS.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                isActive
                  ? "bg-primary/10 text-gold-text font-medium"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )
            }
          >
            <item.icon className="h-4 w-4" />
            {copy[item.label]}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-border space-y-2">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-muted-foreground"
          onClick={() => {
            navigate("/");
            onNavigate?.();
          }}
        >
          <ChevronLeft className="h-4 w-4 mr-2" />
          {copy.back}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-muted-foreground"
          onClick={handleSignOut}
        >
          <LogOut className="h-4 w-4 mr-2" />
          {copy.signOut}
        </Button>
        <p className="text-xs text-muted-foreground truncate px-3">{user?.email}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen min-h-screen-dvh bg-background">
      {/* Desktop Sidebar */}
      {!isMobile && (
        <aside className="fixed left-0 top-0 bottom-0 w-64 border-r border-border bg-card">
          <Sidebar />
        </aside>
      )}

      {/* Main Content */}
      <div className={cn("min-h-screen min-h-screen-dvh", !isMobile && "ml-64")}>
        {/* Header */}
        <header className="sticky top-0 z-sticky bg-background/95 backdrop-blur border-b border-border">
          <div className="flex items-center justify-between h-14 px-4 sm:px-6">
            <div className="flex items-center gap-3">
              {isMobile && (
                <Sheet>
                  <SheetTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11"
                      aria-label={copy.openNav}
                    >
                      <Menu className="h-5 w-5" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="left" className="w-64 p-0">
                    <Sidebar onNavigate={() => {}} />
                  </SheetContent>
                </Sheet>
              )}
              <h1 className="text-lg font-serif text-foreground">{title}</h1>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
