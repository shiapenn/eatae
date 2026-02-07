/**
 * MenuView Page
 * 
 * ## Modification Guide
 * - **Design Tweak**: Update tokens in index.css or tailwind.config.ts
 * - **Logic Swap**: Modify the useMenuData hook for different data sources
 * - **Data Source**: Fetches from saved_menus table via Supabase client
 * 
 * This page displays a shared menu accessible via permanent URL.
 * Guest access is allowed for viewing; interactive actions require auth.
 */

import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { supabase } from '@/integrations/supabase/client';
import { GeneratedMenu, MenuInput } from '@/types/menu';
import { MenuOutput } from '@/components/MenuOutput';
import { AppHeader } from '@/components/AppHeader';
import { AuthModal } from '@/components/AuthModal';
import { LegalFooter } from '@/components/legal';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/i18n/LanguageContext';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

type MenuStatus = 'draft' | 'saved';

interface SavedMenuRecord {
  id: string;
  user_id: string | null;
  menu_data: GeneratedMenu;
  input_data: MenuInput;
  status: MenuStatus;
  carte_blanche_phrase: string;
  location: string;
  dining_date: string;
}

export default function MenuView() {
  const { menuId } = useParams<{ menuId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useLanguage();
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [menuRecord, setMenuRecord] = useState<SavedMenuRecord | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signup');

  // Fetch menu data
  useEffect(() => {
    if (!menuId) {
      setError('Menu not found');
      setLoading(false);
      return;
    }

    const fetchMenu = async () => {
      try {
        const { data, error: fetchError } = await supabase
          .from('saved_menus')
          .select('id, user_id, menu_data, input_data, status, carte_blanche_phrase, location, dining_date')
          .eq('id', menuId)
          .single();

        if (fetchError) {
          if (fetchError.code === 'PGRST116') {
            setError('Menu not found');
          } else {
            setError('Failed to load menu');
          }
          console.error('Fetch error:', fetchError);
          return;
        }

        setMenuRecord(data as unknown as SavedMenuRecord);
      } catch (err) {
        console.error('Error fetching menu:', err);
        setError('Failed to load menu');
      } finally {
        setLoading(false);
      }
    };

    fetchMenu();
  }, [menuId]);

  const handleRegenerate = () => {
    // Navigate to home with the input to regenerate
    if (menuRecord) {
      navigate('/', { state: { startInput: true, prefillInput: menuRecord.input_data } });
    }
  };

  const handleMenuSaved = () => {
    // Refresh the menu record to update status
    if (menuId) {
      supabase
        .from('saved_menus')
        .select('id, user_id, menu_data, input_data, status, carte_blanche_phrase, location, dining_date')
        .eq('id', menuId)
        .single()
        .then(({ data }) => {
          if (data) {
            setMenuRecord(data as unknown as SavedMenuRecord);
          }
        });
    }
  };

  const openAuthModal = (mode: 'signin' | 'signup') => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  const handleCreateNew = () => {
    navigate('/');
  };

  // Check if current user owns this menu
  const isOwner = user && menuRecord?.user_id === user.id;
  const isSaved = menuRecord?.status === 'saved';

  // OG meta data
  const ogTitle = menuRecord?.carte_blanche_phrase || 'Shared Menu';
  const ogDescription = menuRecord 
    ? `${t.shareMenu.date}: ${new Date(menuRecord.dining_date).toLocaleDateString()} • ${menuRecord.location}`
    : 'A personalized menu crafted by AI';

  if (loading) {
    return (
      <main className="min-h-screen bg-background flex flex-col">
        <AppHeader
          user={user}
          onSignIn={() => openAuthModal('signin')}
          onSignUp={() => openAuthModal('signup')}
          onCreateNew={handleCreateNew}
          showCreateButton={false}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal('signup')}
        />
        <div className="flex-1 flex items-center justify-center pt-16">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-8 h-8 animate-spin text-gold" />
            <p className="text-stone">{t.common.loading}</p>
          </div>
        </div>
        <LegalFooter />
      </main>
    );
  }

  if (error || !menuRecord) {
    return (
      <main className="min-h-screen bg-background flex flex-col">
        <Helmet>
          <title>Menu Not Found | WhatEat</title>
        </Helmet>
        <AppHeader
          user={user}
          onSignIn={() => openAuthModal('signin')}
          onSignUp={() => openAuthModal('signup')}
          onCreateNew={handleCreateNew}
          showCreateButton={false}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal('signup')}
        />
        <div className="flex-1 flex items-center justify-center pt-16">
          <div className="flex flex-col items-center gap-6 text-center px-4">
            <h1 className="text-2xl font-serif text-charcoal">{t.menuView?.notFound || 'Menu Not Found'}</h1>
            <p className="text-stone max-w-md">
              {t.menuView?.notFoundDescription || 'This menu may have been deleted or the link is invalid.'}
            </p>
            <Button variant="hero" onClick={() => navigate('/')}>
              {t.menuView?.createNew || 'Create a New Menu'}
            </Button>
          </div>
        </div>
        <LegalFooter />
        <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background flex flex-col transition-colors duration-500">
      <Helmet>
        <title>{ogTitle} | WhatEat</title>
        <meta property="og:title" content={ogTitle} />
        <meta property="og:description" content={ogDescription} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={window.location.href} />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={ogTitle} />
        <meta name="twitter:description" content={ogDescription} />
      </Helmet>

      <AppHeader
        user={user}
        onSignIn={() => openAuthModal('signin')}
        onSignUp={() => openAuthModal('signup')}
        onCreateNew={handleCreateNew}
        showCreateButton={true}
        showAuthButtons={true}
        onMenuClick={() => openAuthModal('signup')}
      />

      <div className="flex-1 flex flex-col pt-16">
        <MenuOutput
          menu={menuRecord.menu_data}
          input={menuRecord.input_data}
          onRegenerate={handleRegenerate}
          user={user}
          isFromLibrary={isSaved && isOwner}
          onMenuSaved={handleMenuSaved}
          menuId={menuId}
          menuStatus={menuRecord.status}
          menuOwnerId={menuRecord.user_id}
        />
      </div>

      <LegalFooter />

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
    </main>
  );
}
