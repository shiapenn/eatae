import { X } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

interface ManifestoProps {
  onClose: () => void;
}

export function Manifesto({ onClose }: ManifestoProps) {
  const { t } = useLanguage();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 py-16 relative bg-background">
      {/* Close button */}
      <button
        onClick={onClose}
        className="absolute top-6 right-6 p-2 text-muted-foreground hover:text-foreground transition-colors rounded-full hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
        aria-label={t.common.close}
      >
        <X className="h-6 w-6" />
      </button>

      {/* Manifesto content - English only, not translated */}
      <article className="max-w-2xl mx-auto">
        <header className="text-center mb-12">
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-serif text-foreground tracking-tight mb-4">Manifesto</h1>
          <div className="w-16 h-px bg-primary mx-auto" />
        </header>

        <div
          className="font-serif text-lg sm:text-xl leading-relaxed text-foreground/90 space-y-8"
          style={{ letterSpacing: "-0.02em" }}
        >
          <p>
            You miss the taste of home—
            <br />
            but the ingredients aren’t the same.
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
            Because great food shouldn’t be exclusive.
            <br />
            It should be flexible, collaborative, and shared.
          </p>

          <p>
            We democratize fine dining—
            <br />
            so every table becomes a place to create, together.
          </p>

          <p className="text-center italic text-muted-foreground pt-8">— The WhatEat Kitchen</p>
        </div>
      </article>
    </div>
  );
}
