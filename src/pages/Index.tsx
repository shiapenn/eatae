import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Hero } from '@/components/Hero';
import { InputForm } from '@/components/InputForm';
import { GeneratingState } from '@/components/GeneratingState';
import { MenuOutput } from '@/components/MenuOutput';
import { MenuInput, GeneratedMenu } from '@/types/menu';
import { supabase } from '@/integrations/supabase/client';
import { User } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { LogIn, LogOut, User as UserIcon } from 'lucide-react';

type AppState = 'hero' | 'input' | 'generating' | 'output';

const Index = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [appState, setAppState] = useState<AppState>('hero');
  const [menuInput, setMenuInput] = useState<MenuInput | null>(null);
  const [generatedMenu, setGeneratedMenu] = useState<GeneratedMenu | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    // Auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Handle viewing saved menus passed via navigation state
  useEffect(() => {
    const state = location.state as { viewMenu?: any } | null;
    if (state?.viewMenu) {
      setGeneratedMenu(state.viewMenu.menu_data);
      setMenuInput(state.viewMenu.input_data);
      setAppState('output');
      // Clear the state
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

      if (error) {
        throw error;
      }

      if (data?.error) {
        throw new Error(data.error);
      }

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
    // This is now handled by the AI response
  };

  const handleRegenerate = async () => {
    // Regenerate with the same input - stays on current page
    if (menuInput) {
      setAppState('generating');
      setIsGenerating(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      try {
        const { data, error } = await supabase.functions.invoke('generate-menu', {
          body: { input: menuInput },
        });

        if (error) {
          throw error;
        }

        if (data?.error) {
          throw new Error(data.error);
        }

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
        setAppState('output'); // Stay on output page on error
      } finally {
        setIsGenerating(false);
      }
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    toast.success('Signed out successfully');
  };

  return (
    <main className="min-h-screen bg-background">
      {/* Header - always visible except during generation */}
      {appState !== 'generating' && (
        <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-sm border-b border-stone/10">
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
            <button 
              onClick={() => setAppState('hero')}
              className="text-xl font-serif text-charcoal hover:text-gold transition-colors"
            >
              WhatEat
            </button>
            <div className="flex items-center gap-4">
              {appState === 'output' && (
                <button 
                  onClick={() => {
                    setMenuInput(null);
                    setGeneratedMenu(null);
                    setAppState('input');
                  }}
                  className="text-sm text-stone hover:text-charcoal transition-colors"
                >
                  New Menu
                </button>
              )}
              {user && (
                <>
                  <button 
                    onClick={() => navigate('/menu-library')}
                    className="text-sm text-stone hover:text-charcoal transition-colors"
                  >
                    Menu
                  </button>
                  <button 
                    onClick={() => navigate('/account')}
                    className="text-sm text-stone hover:text-charcoal transition-colors"
                  >
                    <UserIcon className="w-4 h-4" />
                  </button>
                </>
              )}
              {user ? (
                <button
                  onClick={handleSignOut}
                  className="flex items-center gap-2 text-sm text-stone hover:text-charcoal transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              ) : (
                <button
                  onClick={() => navigate('/auth')}
                  className="flex items-center gap-2 text-sm text-gold hover:text-gold-dark transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span className="hidden sm:inline">Sign In</span>
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Main content with padding for fixed header */}
      <div className={appState !== 'generating' ? 'pt-16' : ''}>
        {appState === 'hero' && <Hero onStart={handleStart} />}
        {appState === 'input' && (
          <InputForm 
            onGenerate={handleGenerate} 
            initialInput={menuInput}
          />
        )}
        {appState === 'generating' && (
          <GeneratingState onComplete={handleGenerationComplete} />
        )}
        {appState === 'output' && menuInput && generatedMenu && (
          <MenuOutput 
            menu={generatedMenu} 
            input={menuInput} 
            onRegenerate={handleRegenerate}
            user={user}
          />
        )}
      </div>
    </main>
  );
};

export default Index;
