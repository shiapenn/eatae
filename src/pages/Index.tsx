import { useState } from 'react';
import { Hero } from '@/components/Hero';
import { InputForm } from '@/components/InputForm';
import { GeneratingState } from '@/components/GeneratingState';
import { MenuOutput } from '@/components/MenuOutput';
import { MenuInput, GeneratedMenu } from '@/types/menu';
import { mockMenu } from '@/data/mockMenu';

type AppState = 'hero' | 'input' | 'generating' | 'output';

const Index = () => {
  const [appState, setAppState] = useState<AppState>('hero');
  const [menuInput, setMenuInput] = useState<MenuInput | null>(null);
  const [generatedMenu, setGeneratedMenu] = useState<GeneratedMenu | null>(null);

  const handleStart = () => {
    setAppState('input');
    // Smooth scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGenerate = (input: MenuInput) => {
    setMenuInput(input);
    setAppState('generating');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGenerationComplete = () => {
    // In production, this would come from the AI API
    setGeneratedMenu(mockMenu);
    setAppState('output');
  };

  const handleRegenerate = () => {
    setAppState('input');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
              WeEat
            </button>
            {appState === 'output' && (
              <button 
                onClick={handleRegenerate}
                className="text-sm text-stone hover:text-charcoal transition-colors"
              >
                New Menu
              </button>
            )}
          </div>
        </header>
      )}

      {/* Main content with padding for fixed header */}
      <div className={appState !== 'generating' ? 'pt-16' : ''}>
        {appState === 'hero' && <Hero onStart={handleStart} />}
        {appState === 'input' && <InputForm onGenerate={handleGenerate} />}
        {appState === 'generating' && <GeneratingState onComplete={handleGenerationComplete} />}
        {appState === 'output' && menuInput && generatedMenu && (
          <MenuOutput 
            menu={generatedMenu} 
            input={menuInput} 
            onRegenerate={handleRegenerate} 
          />
        )}
      </div>
    </main>
  );
};

export default Index;
