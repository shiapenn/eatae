// Watermarked PDF Preview - Shows limited preview for unauthenticated users
// Displays watermark with "Sign up for full version" message

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Lock, Download, FileText, Check } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { GeneratedMenu, MenuInput } from '@/types/menu';

interface WatermarkedPdfPreviewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menu: GeneratedMenu;
  input: MenuInput;
  onSignUp: () => void;
}

export function WatermarkedPdfPreview({
  open,
  onOpenChange,
  menu,
  input,
  onSignUp,
}: WatermarkedPdfPreviewProps) {
  const { t } = useLanguage();

  const handleSignUp = () => {
    onOpenChange(false);
    onSignUp();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl text-charcoal flex items-center gap-2">
            <FileText className="w-6 h-6 text-gold" />
            {t.authGate?.pdfPreviewTitle || 'PDF Export Preview'}
          </DialogTitle>
          <DialogDescription className="text-stone">
            {t.authGate?.pdfPreviewDescription || 'See what your menu will look like as a PDF'}
          </DialogDescription>
        </DialogHeader>

        {/* Preview mockup */}
        <div className="relative my-4">
          {/* Fake PDF preview */}
          <div className="bg-white border border-stone/20 rounded-lg p-6 shadow-inner">
            {/* Header */}
            <div className="text-center mb-4">
              <p className="text-xs text-gold tracking-widest uppercase mb-1">Carte Blanche</p>
              <h3 className="font-serif text-lg text-charcoal">{menu.carteBlanche.phrase}</h3>
              <p className="text-gold text-sm">{menu.carteBlanche.symbol}</p>
            </div>

            {/* Manifesto preview */}
            <div className="border-t border-b border-stone/10 py-3 mb-4">
              <p className="text-xs text-stone italic text-center">
                {menu.manifesto[0]}
              </p>
            </div>

            {/* First dish only */}
            <div className="mb-4">
              <div className="flex justify-between items-baseline mb-1">
                <span className="font-serif text-sm text-charcoal">{menu.dishes[0]?.name}</span>
                <span className="text-xs text-gold">${menu.dishes[0]?.cost}</span>
              </div>
              <p className="text-xs text-stone line-clamp-2">{menu.dishes[0]?.intro}</p>
            </div>

            {/* Blurred remaining content */}
            <div className="space-y-2 opacity-30 blur-[2px]">
              <div className="h-3 bg-stone/20 rounded w-3/4" />
              <div className="h-3 bg-stone/20 rounded w-1/2" />
              <div className="h-3 bg-stone/20 rounded w-2/3" />
              <div className="h-3 bg-stone/20 rounded w-full" />
            </div>
          </div>

          {/* Watermark overlay */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="bg-charcoal/5 backdrop-blur-[1px] rounded-lg px-6 py-3 border border-charcoal/10 rotate-[-12deg]">
              <p className="text-charcoal/40 font-serif text-sm tracking-wide">
                {t.authGate?.samplePreview || 'SAMPLE PREVIEW'}
              </p>
            </div>
          </div>
        </div>

        {/* What's included in full version */}
        <div className="bg-gold/5 rounded-lg p-4 mb-4">
          <p className="text-sm font-medium text-charcoal mb-2">
            {t.authGate?.fullVersionIncludes || 'Full version includes:'}
          </p>
          <ul className="space-y-1.5">
            {[
              t.authGate?.allDishes || 'All dishes with full descriptions',
              t.authGate?.elegantTemplates || 'Multiple elegant template designs',
              t.authGate?.costBreakdown || "Chef's notes and cost breakdown",
              t.authGate?.printReady || 'Print-ready A4 formatting',
            ].map((item, i) => (
              <li key={i} className="flex items-center gap-2 text-xs text-charcoal/70">
                <Check className="w-3 h-3 text-gold flex-shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        {/* Actions */}
        <div className="space-y-3">
          <Button variant="hero" size="lg" className="w-full gap-2" onClick={handleSignUp}>
            {t.authGate?.ctaExportPdf || 'Create account to export clean PDFs'}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="w-full text-stone"
            onClick={() => onOpenChange(false)}
          >
            {t.authGate?.continueAsGuest || 'Continue as guest'}
          </Button>
          <p className="text-center text-sm text-stone">
            {t.authGate?.alreadyHaveAccount || 'Already have an account?'}{' '}
            <button
              onClick={handleSignUp}
              className="text-gold hover:text-gold/80 underline underline-offset-2 font-medium transition-colors"
            >
              {t.authGate?.logIn || 'Log in'}
            </button>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
