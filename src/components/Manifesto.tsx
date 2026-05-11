import { X } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

interface ManifestoProps {
  onClose: () => void;
}

export function Manifesto({ onClose }: ManifestoProps) {
  const { t } = useLanguage();

  return (
    <div
      className="flex flex-col items-center justify-start px-4 sm:px-6 bg-background"
      style={{ height: "100%", overflowY: "auto" }}
    >
      <article className="max-w-2xl w-full mx-auto text-center flex flex-col items-center min-h-0 flex-shrink py-6 sm:py-10 my-auto">
        <header className="mb-4 sm:mb-6">
          <h1 className="text-2xl sm:text-4xl md:text-5xl font-serif text-foreground tracking-tight mb-2 sm:mb-3">
            Manifesto
          </h1>
          <div className="w-10 sm:w-12 h-px bg-primary mx-auto" />
        </header>

        <div
          className="font-serif text-sm sm:text-lg leading-relaxed text-foreground/90 space-y-3 sm:space-y-5"
          style={{ letterSpacing: "-0.02em" }}
        >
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

          <p className="italic text-muted-foreground pt-3 sm:pt-4">— Eatae</p>
        </div>

        <button
          onClick={onClose}
          className="mt-4 sm:mt-6 p-3 text-muted-foreground hover:text-foreground transition-colors rounded-full hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label={t.common.close}
        >
          <X className="h-4 w-4 sm:h-5 sm:w-5" />
        </button>
      </article>
    </div>
  );
}
