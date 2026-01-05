import { useEffect, useCallback } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ManifestoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ManifestoModal({ isOpen, onClose }: ManifestoModalProps) {
  // Handle Escape key
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    }
  }, [onClose]);

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, handleKeyDown]);

  if (!isOpen) return null;

  return (
    <div 
      className={`fixed inset-0 z-50 ${isOpen ? 'animate-page-turn-in' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="manifesto-title"
    >
      {/* Page turn overlay */}
      <div className="absolute inset-0 bg-[#fafaf9] origin-right">
        {/* Close button */}
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          className="absolute top-6 right-6 z-10 text-stone hover:text-charcoal hover:bg-transparent"
          aria-label="Close manifesto"
        >
          <X className="h-5 w-5" />
        </Button>

        {/* Manifesto content */}
        <div className="h-full w-full overflow-auto flex items-center justify-center p-8 sm:p-12">
          <div className="max-w-2xl mx-auto text-center animate-fade-in" style={{ animationDelay: '0.3s' }}>
            <h2 id="manifesto-title" className="sr-only">Our Story</h2>
            
            {/* Manifesto text - English only, not translated */}
            <div className="font-serif text-lg sm:text-xl leading-relaxed text-charcoal space-y-8">
              {/* Stanza 1 */}
              <p className="italic text-stone">
                You miss the taste of home—<br />
                but the ingredients aren't the same.
              </p>

              {/* Stanza 2 */}
              <p className="italic text-stone">
                You cook for friends and family—<br />
                but everyone wants something different.
              </p>

              {/* Stanza 3 */}
              <p className="italic text-stone">
                You want to try something bold—<br />
                but time, tools, and groceries say otherwise.
              </p>

              {/* Bridge */}
              <p className="text-xl font-medium text-charcoal my-10">
                So we choose fusion.
              </p>

              {/* Core values */}
              <div className="space-y-2 text-charcoal">
                <p>Menus designed for where you are.</p>
                <p>Recipes built around what you have.</p>
                <p>Fine-dining ideas, adapted to real kitchens and real moments.</p>
              </div>

              {/* Philosophy */}
              <div className="space-y-2 text-stone mt-10">
                <p>Because great food shouldn't be exclusive.</p>
                <p>It should be flexible, collaborative, and shared.</p>
              </div>

              {/* Closing statement */}
              <p className="text-xl font-medium text-charcoal mt-10">
                We democratize fine dining—<br />
                so every table becomes a place to create, together.
              </p>
            </div>

            {/* Close text button */}
            <button
              onClick={onClose}
              className="mt-12 text-sm text-stone hover:text-charcoal transition-colors underline underline-offset-4"
            >
              Return to menu
            </button>
          </div>
        </div>
      </div>

      {/* Page shadow effect */}
      <div className="absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-black/5 to-transparent pointer-events-none" />
    </div>
  );
}
