// Optimized from Version 1
// Fix: Eliminates duplicate header code across Index.tsx, MenuLibrary.tsx, Account.tsx
// Improve: Single source of truth for header styling and behavior

import { useNavigate, useLocation } from 'react-router-dom';
import { User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { UserDropdown } from '@/components/UserDropdown';
import { useLanguage } from '@/i18n/LanguageContext';
import { toast } from 'sonner';
import logo from '@/assets/logo.png';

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
  const location = useLocation();
  const { t } = useLanguage();

  const isMenuLibrary = location.pathname === '/menu-library';
  const isPricing = location.pathname === '/pricing';

  const handleMenuClick = () => {
    if (user) {
      navigate('/menu-library');
    } else {
      toast.info(t.navigation.createAccountToViewMenus, {
        action: onMenuClick ? {
          label: t.header.createAccount,
          onClick: onMenuClick,
        } : undefined,
      });
    }
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-sm border-b border-stone/10">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between">
        <div className="flex items-center gap-2 sm:gap-6">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 sm:gap-2 text-lg sm:text-xl font-serif text-charcoal hover:text-gold transition-colors"
          >
            <img src={logo} alt="WhatEat" className="h-6 sm:h-8 w-auto" />
            <span className="hidden xs:inline">WhatEat</span>
          </button>
          <nav className="flex items-center gap-3 sm:gap-4">
            <button
              onClick={handleMenuClick}
              className={`text-xs sm:text-sm transition-colors ${
                isMenuLibrary ? 'text-gold font-medium' : 'text-stone hover:text-charcoal'
              }`}
            >
              {t.header.menu}
            </button>
            <button
              onClick={() => navigate('/pricing')}
              className={`text-xs sm:text-sm transition-colors ${
                isPricing ? 'text-gold font-medium' : 'text-stone hover:text-charcoal'
              }`}
            >
              {t.header.pricing}
            </button>
          </nav>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          {showCreateButton && onCreateNew && (
            <Button
              variant="outline"
              size="sm"
              onClick={onCreateNew}
              className="font-serif border-stone/20 hover:border-gold text-xs sm:text-sm h-8 sm:h-9 px-2 sm:px-3"
            >
              {t.header.create}
            </Button>
          )}
          {user ? (
            <UserDropdown user={user} />
          ) : (
            showAuthButtons && onSignIn && onSignUp && (
              <div className="flex items-center gap-1 sm:gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onSignIn}
                  className="font-serif text-stone hover:text-charcoal text-xs sm:text-sm h-8 sm:h-9 px-2 sm:px-3"
                >
                  {t.header.logIn}
                </Button>
                <Button
                  variant="hero"
                  size="sm"
                  onClick={onSignUp}
                  className="text-xs sm:text-sm h-8 sm:h-9 px-2 sm:px-3"
                >
                  {t.header.createAccount}
                </Button>
              </div>
            )
          )}
        </div>
      </div>
    </header>
  );
}
