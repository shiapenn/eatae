// Optimized from Version 1
// Fix: Eliminates duplicate header code across Index.tsx, MenuLibrary.tsx, Account.tsx
// Improve: Single source of truth for header styling and behavior

import { useNavigate, useLocation } from "react-router-dom";
import { User } from "@supabase/supabase-js";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UserDropdown } from "@/components/UserDropdown";
import { useQueryClient } from "@tanstack/react-query";
import { prefetchAccountPages } from "@/hooks/useAccountPageData";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";
import logo from "@/assets/logo.png";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";

interface AppHeaderProps {
  user: User | null;
  onSignIn?: () => void;
  onSignUp?: () => void;
  onCreateNew?: () => void;
  showCreateButton?: boolean;
  showAuthButtons?: boolean;
  onMenuClick?: () => void;
}

export function AppHeader({
  user,
  onSignIn,
  onSignUp,
  onCreateNew,
  showCreateButton = false,
  showAuthButtons = true,
  onMenuClick,
}: AppHeaderProps) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const location = useLocation();
  const { t } = useLanguage();
  const isMobile = useIsMobile();

  const isMenuLibrary = location.pathname === "/menu";
  const isPricing = location.pathname === "/pricing";

  const handleMenuClick = () => {
    if (user) {
      prefetchAccountPages(client, user);
      navigate("/menu");
    } else {
      toast.info(t.navigation.createAccountToViewMenus, {
        action: onMenuClick
          ? {
              label: t.header.createAccount,
              onClick: onMenuClick,
            }
          : undefined,
      });
    }
  };

  const NavLinks = ({
    onNavigate,
    vertical = false,
  }: {
    onNavigate?: () => void;
    vertical?: boolean;
  }) => (
    <>
      <Button
        variant="navLink"
        data-active={isMenuLibrary}
        onClick={() => {
          handleMenuClick();
          onNavigate?.();
        }}
        className={vertical ? "justify-start w-full" : ""}
      >
        {t.header.menu}
      </Button>
      <Button
        variant="navLink"
        data-active={isPricing}
        onClick={() => {
          navigate("/pricing");
          onNavigate?.();
        }}
        className={vertical ? "justify-start w-full" : ""}
      >
        {t.header.pricing}
      </Button>
    </>
  );

  const AuthButtons = ({
    onNavigate,
    vertical = false,
  }: {
    onNavigate?: () => void;
    vertical?: boolean;
  }) => (
    <>
      {showCreateButton && onCreateNew && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onCreateNew();
            onNavigate?.();
          }}
          className={`font-serif border-stone/20 hover:border-gold text-sm h-9 ${vertical ? "w-full" : ""}`}
        >
          {t.header.create}
        </Button>
      )}
      {user ? (
        <UserDropdown user={user} />
      ) : (
        showAuthButtons &&
        onSignIn &&
        onSignUp && (
          <div className={`flex ${vertical ? "flex-col w-full" : "items-center"} gap-2`}>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onSignIn();
                onNavigate?.();
              }}
              className={`font-serif text-sm h-9 ${vertical ? "w-full" : ""}`}
            >
              {t.header.logIn}
            </Button>
            <Button
              variant="hero"
              size="sm"
              onClick={() => {
                onSignUp();
                onNavigate?.();
              }}
              className={`text-sm h-9 ${vertical ? "w-full" : ""}`}
            >
              {t.header.createAccount}
            </Button>
          </div>
        )
      )}
    </>
  );

  return (
    <header className="fixed top-0 left-0 right-0 z-sticky bg-background/70 backdrop-blur-md border-b border-stone/10">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between">
        {/* Logo and Brand */}
        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-1.5 sm:gap-2 text-lg sm:text-xl font-serif text-charcoal hover:text-gold transition-colors"
        >
          <img src={logo} alt="Eatae" className="h-6 sm:h-8 w-auto" />
          <span className="hidden xs:inline">Eatae</span>
        </button>

        {/* Desktop Navigation */}
        {!isMobile && (
          <>
            <nav className="flex items-center gap-4 ml-6">
              <NavLinks />
            </nav>
            <div className="flex items-center gap-3 ml-auto">
              <AuthButtons />
            </div>
          </>
        )}

        {/* Mobile Hamburger Menu */}
        {isMobile && (
          <Drawer>
            <DrawerTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11"
                aria-label={t.header.openNav}
              >
                <Menu className="h-5 w-5 text-charcoal" />
              </Button>
            </DrawerTrigger>
            <DrawerContent>
              <DrawerHeader className="border-b border-stone/10">
                <DrawerTitle className="font-serif text-charcoal flex items-center gap-2">
                  <img src={logo} alt="Eatae" className="h-6 w-auto" />
                  Eatae
                </DrawerTitle>
              </DrawerHeader>
              <div className="p-4 flex flex-col gap-4">
                <nav className="flex flex-col gap-2">
                  <DrawerClose asChild>
                    <div className="flex flex-col gap-2">
                      <NavLinks onNavigate={() => {}} vertical />
                    </div>
                  </DrawerClose>
                </nav>
                <div className="border-t border-stone/10 pt-4 flex flex-col gap-2">
                  <AuthButtons vertical />
                </div>
              </div>
            </DrawerContent>
          </Drawer>
        )}
      </div>
    </header>
  );
}
