import { X } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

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
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-serif text-foreground tracking-tight mb-4">
            Manifesto
          </h1>
          <div className="w-16 h-px bg-primary mx-auto" />
        </header>

        <div className="font-serif text-lg sm:text-xl leading-relaxed text-foreground/90 space-y-8" style={{ letterSpacing: '-0.02em' }}>
          <p>
            We believe that every meal is a moment—<br />
            a convergence of place, season, and intention.
          </p>

          <p>
            In a world of infinite recipes,<br />
            we choose constraint as liberation.<br />
            Budget becomes canvas.<br />
            Locality becomes language.<br />
            The calendar becomes our co-author.
          </p>

          <p>
            WhatEat does not tell you what to eat.<br />
            It listens to where you are,<br />
            when you are,<br />
            and who will gather at your table—<br />
            then speaks back in courses and flavors.
          </p>

          <p>
            We honor the terroir:<br />
            the soil that shapes the radish,<br />
            the microclimate that sweetens the grape,<br />
            the tradition that ferments the bean.
          </p>

          <p>
            We respect the rhythm:<br />
            the lunar pause before the harvest,<br />
            the solar term that signals ripeness,<br />
            the quiet wisdom of eating in time.
          </p>

          <p>
            Our menus are not prescriptions.<br />
            They are invitations—<br />
            to explore, to adapt, to improvise.<br />
            To cook with intention.<br />
            To dine with presence.
          </p>

          <p>
            This is WhatEat.<br />
            Where microclimate meets menu.<br />
            Where algorithms honor ancestors.<br />
            Where every dish tells a story<br />
            that begins with the earth<br />
            and ends at your table.
          </p>

          <p className="text-center italic text-muted-foreground pt-8">
            — The WhatEat Kitchen
          </p>
        </div>
      </article>
    </div>
  );
}
