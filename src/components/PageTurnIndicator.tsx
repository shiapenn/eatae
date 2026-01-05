import { BookOpen } from 'lucide-react';

interface PageTurnIndicatorProps {
  onClick: () => void;
}

export function PageTurnIndicator({ onClick }: PageTurnIndicatorProps) {
  return (
    <button
      onClick={onClick}
      className="group fixed bottom-6 right-6 z-40 flex items-center gap-2 text-[#999] hover:text-charcoal transition-colors duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
      aria-label="Read our story"
    >
      {/* Label - visible on hover/focus */}
      <span className="text-xs opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-300 hidden sm:inline">
        Our story
      </span>
      
      {/* Folded corner / book icon */}
      <div className="relative w-10 h-10 flex items-center justify-center">
        {/* Folded corner effect */}
        <div className="absolute bottom-0 right-0 w-6 h-6 overflow-hidden">
          <div className="absolute bottom-0 right-0 w-8 h-8 bg-gradient-to-tl from-stone/20 to-transparent transform rotate-0 origin-bottom-right group-hover:from-stone/40 transition-colors duration-300" 
               style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }} 
          />
        </div>
        
        {/* Book icon */}
        <BookOpen className="h-5 w-5 relative z-10 group-hover:scale-110 transition-transform duration-300" strokeWidth={1.5} />
      </div>
    </button>
  );
}
