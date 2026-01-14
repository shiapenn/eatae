// Optimized from Version 1
// Fix: Removed duplicate handleRegenerate logic, unused handleGenerationComplete
// Improve: Uses centralized useAuth hook and AppHeader component

import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { BookFlipContainer } from '@/components/BookFlipContainer';
import { InputForm } from '@/components/InputForm';
import { GeneratingState } from '@/components/GeneratingState';
import { MenuOutput } from '@/components/MenuOutput';
import { MenuInput, GeneratedMenu } from '@/types/menu';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { AuthModal } from '@/components/AuthModal';
import { AppHeader } from '@/components/AppHeader';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { getPendingMenuSave, clearPendingMenuSave } from '@/lib/pendingMenuSave';
import { LegalFooter } from '@/components/legal';

type AppState = 'hero' | 'input' | 'generating' | 'output';

const Index = () => {
  const location = useLocation();
  const { user } = useAuth();
  const { incrementMenuGeneration } = useSubscription(user);
  const [appState, setAppState] = useState<AppState>('hero');
  const [menuInput, setMenuInput] = useState<MenuInput | null>(null);
  const [generatedMenu, setGeneratedMenu] = useState<GeneratedMenu | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signup');

  // Handle OAuth redirect errors
  useEffect(() => {
    const url = new URL(window.location.href);
    const searchParams = url.searchParams;
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));

    const err = searchParams.get('error') ?? hashParams.get('error');
    const errDesc = searchParams.get('error_description') ?? hashParams.get('error_description');

    if (err || errDesc) {
      const message = decodeURIComponent((errDesc ?? err ?? 'Authentication failed').replace(/\+/g, ' '));
      toast.error(message);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Restore pending menu after OAuth redirect
  useEffect(() => {
    if (!user) return;

    const pending = getPendingMenuSave();
    if (!pending) return;

    if (!menuInput || !generatedMenu) {
      setMenuInput(pending.input);
      setGeneratedMenu(pending.menu);
      setAppState('output');
      toast.success('Welcome back! Click "Save Menu" to save your menu.');
    }

    clearPendingMenuSave();
  }, [user, menuInput, generatedMenu]);

  // Track if viewing from library
  const [isFromLibrary, setIsFromLibrary] = useState(false);

  // Handle navigation state (view menu or start input)
  useEffect(() => {
    const state = location.state as { viewMenu?: any; startInput?: boolean } | null;
    if (state?.viewMenu) {
      setGeneratedMenu(state.viewMenu.menu_data);
      setMenuInput(state.viewMenu.input_data);
      setIsFromLibrary(true);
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

  // Unified menu generation logic (DRY fix)
  const generateMenu = useCallback(async (input: MenuInput, isRegenerate = false) => {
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
        
        // Track menu generation usage
        await incrementMenuGeneration();
        
        if (isRegenerate) {
          toast.success('Menu regenerated!');
        }
      } else {
        throw new Error('No menu data received');
      }
    } catch (error) {
      console.error('Generation error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to generate menu. Please try again.');
      setAppState(isRegenerate ? 'output' : 'input');
    } finally {
      setIsGenerating(false);
    }
  }, [incrementMenuGeneration]);

  const handleGenerate = (input: MenuInput) => generateMenu(input, false);

  const handleRegenerate = () => {
    if (menuInput) {
      generateMenu(menuInput, true);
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
    <main className="min-h-screen bg-background flex flex-col">
      {appState !== 'generating' && (
        <AppHeader
          user={user}
          onSignIn={() => openAuthModal('signin')}
          onSignUp={() => openAuthModal('signup')}
          onCreateNew={handleCreateNew}
          showCreateButton={appState !== 'hero' && appState !== 'input'}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal('signup')}
        />
      )}

      <div className={`flex-1 ${appState !== 'generating' ? 'pt-16' : ''}`}>
        {appState === 'hero' && <BookFlipContainer onStart={handleStart} />}
        {appState === 'input' && <InputForm onGenerate={handleGenerate} initialInput={menuInput} />}
        {appState === 'generating' && <GeneratingState onComplete={() => {}} />}
        {appState === 'output' && menuInput && generatedMenu && (
          <MenuOutput 
            menu={generatedMenu} 
            input={menuInput} 
            onRegenerate={handleRegenerate} 
            user={user} 
            isFromLibrary={isFromLibrary}
            onMenuSaved={() => setIsFromLibrary(true)}
          />
        )}
      </div>

      {appState !== 'generating' && <LegalFooter />}

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
    </main>
  );
};

export default Index;
