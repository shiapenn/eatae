import { X } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

interface ManifestoProps {
  onClose: () => void;
}

export function Manifesto({ onClose }: ManifestoProps) {
  const { t } = useLanguage();

  return (
    <div className="h-full w-full flex flex-col items-center justify-between px-4 xs:px-6 py-4 xs:py-6 sm:py-8 bg-background">
      {/* Spacer to balance the close button so the article stays vertically centered */}
      <div aria-hidden className="shrink-0 h-10 sm:h-14" />

      {/* Manifesto content - English only, not translated */}
      <article className="flex-1 min-h-0 overflow-y-auto w-full max-w-2xl mx-auto text-center flex flex-col items-center justify-center">
        <header className="mb-3 xs:mb-4 sm:mb-6">
          <h1 className="text-2xl xs:text-3xl sm:text-4xl md:text-5xl font-serif text-foreground tracking-tight mb-2 xs:mb-3">
            Manifesto
          </h1>
          <div className="w-10 sm:w-12 h-px bg-primary mx-auto" />
        </header>

        <div className="font-serif text-sm xs:text-base sm:text-lg leading-relaxed text-foreground/90 space-y-2 xs:space-y-3 sm:space-y-5 tracking-tight">
          <p>
            You miss the taste of home—
            <br />
            but the ingredients aren't the same.
          </p>

          <p>
            You cook for friends and family—
            <br />
            but everyone wants something different.
          </p>

          <p>So we choose fusion.</p>

          <p>
            Menus designed for where you are.
            <br />
            Recipes built around what you have.
            <br />
            Fine-dining ideas, adapted to real kitchens and real moments.
          </p>

          <p>
            Because great food shouldn't be exclusive.
            <br />
            It should be flexible, collaborative, and shared.
          </p>

          <p>
            We democratize fine dining—
            <br />
            so every table becomes a place to create, together.
          </p>

          <p className="italic text-muted-foreground pt-2 xs:pt-3 sm:pt-4">— Eatae</p>
        </div>
      </article>

      {/* Close button — sibling of <article>, always visible at the bottom */}
      <button
        onClick={onClose}
        className="shrink-0 mt-3 xs:mt-4 sm:mt-6 p-3 text-muted-foreground hover:text-foreground transition-colors rounded-full hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
        aria-label={t.common.close}
      >
        <X className="h-4 w-4 xs:h-5 xs:w-5" />
      </button>
    </div>
  );
}
