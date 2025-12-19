import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Hero } from '@/components/Hero';
import { InputForm } from '@/components/InputForm';
import { GeneratingState } from '@/components/GeneratingState';
import { MenuOutput } from '@/components/MenuOutput';
import { MenuInput, GeneratedMenu } from '@/types/menu';
import { supabase } from '@/integrations/supabase/client';
import { User } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { UserDropdown } from '@/components/UserDropdown';
import { AuthModal } from '@/components/AuthModal';
import { Button } from '@/components/ui/button';
import { getPendingMenuSave, clearPendingMenuSave } from '@/lib/pendingMenuSave';

type AppState = 'hero' | 'input' | 'generating' | 'output';

const Index = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [appState, setAppState] = useState<AppState>('hero');
  const [menuInput, setMenuInput] = useState<MenuInput | null>(null);
  const [generatedMenu, setGeneratedMenu] = useState<GeneratedMenu | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signup');
  const pendingAutoSaveRef = useRef(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    const searchParams = url.searchParams;
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));

    const err = searchParams.get('error') ?? hashParams.get('error');
    const errDesc = searchParams.get('error_description') ?? hashParams.get('error_description');

    if (err || errDesc) {
      // Avoid logging sensitive URL fragments/tokens.
      console.error('OAuth redirect error received', { err, hasDescription: Boolean(errDesc) });
      const message = decodeURIComponent((errDesc ?? err ?? 'Authentication failed').replace(/\+/g, ' '));
      toast.error(message);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  // If a user clicked "Save Menu" before auth and we had to redirect (e.g. Google OAuth),
  // restore the menu + auto-save once the session exists.
  useEffect(() => {
    if (!user) return;

    const pending = getPendingMenuSave();
    if (!pending) return;
    if (pendingAutoSaveRef.current) return;

    // Restore menu on screen if the redirect wiped state.
    if (!menuInput || !generatedMenu) {
      setMenuInput(pending.input);
      setGeneratedMenu(pending.menu);
      setAppState('output');
    }

    pendingAutoSaveRef.current = true;

    (async () => {
      try {
        const { error } = await supabase
          .from('saved_menus')
          .insert({
            user_id: user.id,
            menu_name: pending.menu.carteBlanche.phrase,
            carte_blanche_phrase: pending.menu.carteBlanche.phrase,
            carte_blanche_symbol: pending.menu.carteBlanche.symbol,
            dining_date: pending.input.date,
            diners: pending.input.persons,
            location: pending.input.location,
            budget: pending.input.budget,
            currency: pending.input.currency,
            menu_data: pending.menu as any,
            input_data: pending.input as any,
          } as any);

        if (error) throw error;

        clearPendingMenuSave();
        toast.success('Menu saved! View it in your Menu library.', {
          action: {
            label: 'View Menu',
            onClick: () => navigate('/menu-library'),
          },
        });
      } catch (e) {
        // Allow retry if something transient failed.
        pendingAutoSaveRef.current = false;
        toast.error('Failed to save menu');
      }
    })();
  }, [user, navigate, menuInput, generatedMenu]);

  useEffect(() => {
    const state = location.state as { viewMenu?: any; startInput?: boolean } | null;
    if (state?.viewMenu) {
      setGeneratedMenu(state.viewMenu.menu_data);
      setMenuInput(state.viewMenu.input_data);
      setAppState('output');
      window.history.replaceState({}, document.title);
    } else if (state?.startInput) {
      setAppState('input');
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const handleStart = () => {
    setAppState('input');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGenerate = async (input: MenuInput) => {
    setMenuInput(input);
    setAppState('generating');
    setIsGenerating(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const { data, error } = await supabase.functions.invoke('generate-menu', {
        body: { input },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.menu) {
        setGeneratedMenu(data.menu);
        setAppState('output');
      } else {
        throw new Error('No menu data received');
      }
    } catch (error) {
      console.error('Generation error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to generate menu. Please try again.');
      setAppState('input');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerationComplete = () => {
    // Handled by AI response
  };

  const handleRegenerate = async () => {
    if (menuInput) {
      setAppState('generating');
      setIsGenerating(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      try {
        const { data, error } = await supabase.functions.invoke('generate-menu', {
          body: { input: menuInput },
        });

        if (error) throw error;
        if (data?.error) throw new Error(data.error);

        if (data?.menu) {
          setGeneratedMenu(data.menu);
          setAppState('output');
          toast.success('Menu regenerated!');
        } else {
          throw new Error('No menu data received');
        }
      } catch (error) {
        console.error('Regeneration error:', error);
        toast.error(error instanceof Error ? error.message : 'Failed to regenerate menu. Please try again.');
        setAppState('output');
      } finally {
        setIsGenerating(false);
      }
    }
  };

  const handleCreateNew = () => {
    setMenuInput(null);
    setGeneratedMenu(null);
    setAppState('input');
  };

  const openAuthModal = (mode: 'signin' | 'signup') => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  return (
    <main className="min-h-screen bg-background">
      {appState !== 'generating' && (
        <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-sm border-b border-stone/10">
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-6">
              <button
                onClick={() => setAppState('hero')}
                className="text-xl font-serif text-charcoal hover:text-gold transition-colors"
              >
                WhatEat
              </button>
              {user && (
                <button
                  onClick={() => navigate('/menu-library')}
                  className="text-sm text-stone hover:text-charcoal transition-colors"
                >
                  Menu
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              {appState !== 'hero' && appState !== 'input' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCreateNew}
                  className="border-stone/20 hover:border-gold"
                >
                  Create
                </Button>
              )}
              {user ? (
                <UserDropdown user={user} />
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openAuthModal('signin')}
                    className="text-stone hover:text-charcoal"
                  >
                    Sign in
                  </Button>
                  <Button variant="hero" size="sm" onClick={() => openAuthModal('signup')}>
                    Sign up
                  </Button>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      <div className={appState !== 'generating' ? 'pt-16' : ''}>
        {appState === 'hero' && <Hero onStart={handleStart} />}
        {appState === 'input' && <InputForm onGenerate={handleGenerate} initialInput={menuInput} />}
        {appState === 'generating' && <GeneratingState onComplete={handleGenerationComplete} />}
        {appState === 'output' && menuInput && generatedMenu && (
          <MenuOutput menu={generatedMenu} input={menuInput} onRegenerate={handleRegenerate} user={user} />
        )}
      </div>

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
    </main>
  );
};

export default Index;
