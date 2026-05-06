// Feature Gate Modal - Shows auth prompt with value proposition
// Appears when unregistered users attempt restricted actions

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Check, Lock, Sparkles } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { GatedFeature } from "@/hooks/useAuthGate";
import { cn } from "@/lib/utils";

interface FeatureGateModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  feature: GatedFeature | null;
  onSignUp: () => void;
  onContinueAsGuest?: () => void;
  featureMessage?: {
    title: string;
    description: string;
    valueProp: string[];
  };
}

const FEATURE_ICONS: Record<GatedFeature, React.ReactNode> = {
  view_recipe: <Sparkles className="w-6 h-6" />,
  save_menu: <Lock className="w-6 h-6" />,
  export_pdf: <Lock className="w-6 h-6" />,
  regenerate_menu: <Sparkles className="w-6 h-6" />,
};

export function FeatureGateModal({
  open,
  onOpenChange,
  feature,
  onSignUp,
  onContinueAsGuest,
  featureMessage,
}: FeatureGateModalProps) {
  const { t } = useLanguage();

  if (!feature || !featureMessage) return null;

  const handleSignUp = () => {
    onOpenChange(false);
    onSignUp();
  };

  const handleContinueAsGuest = () => {
    onOpenChange(false);
    onContinueAsGuest?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="text-center sm:text-left">
          <div className="mx-auto sm:mx-0 w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center text-gold mb-4">
            {FEATURE_ICONS[feature]}
          </div>
          <DialogTitle className="font-serif text-2xl text-charcoal">
            {featureMessage.title}
          </DialogTitle>
          <DialogDescription className="text-stone">{featureMessage.description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Value propositions */}
          <ul className="space-y-3">
            {featureMessage.valueProp.map((prop, i) => (
              <li key={i} className="flex items-start gap-3">
                <div className="flex-shrink-0 w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center mt-0.5">
                  <Check className="w-3 h-3 text-gold" />
                </div>
                <span className="text-sm text-charcoal/80">{prop}</span>
              </li>
            ))}
          </ul>

          {/* Free badge - only show for non-save_menu features */}
          {feature !== "save_menu" && (
            <div className="flex items-center justify-center gap-2 py-2">
              <span className="text-xs font-medium text-gold bg-gold/10 px-3 py-1 rounded-full">
                {t.authGate?.freeForever || "Free forever"}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <Button variant="hero" size="lg" className="w-full" onClick={handleSignUp}>
            {feature === "view_recipe" &&
              (t.authGate?.ctaViewRecipe || "Create account to view full recipes")}
            {feature === "save_menu" &&
              (t.authGate?.ctaSaveMenu || "Create account to save this menu")}
            {feature === "export_pdf" &&
              (t.authGate?.ctaExportPdf || "Create account to export clean PDFs")}
            {feature === "regenerate_menu" &&
              (t.authGate?.ctaRegenerate || "Create account to refresh menus")}
          </Button>

          {onContinueAsGuest && (
            <Button variant="gold" size="lg" className="w-full" onClick={handleContinueAsGuest}>
              {t.authGate?.continueAsGuest || "Continue as guest"}
            </Button>
          )}

          <p className="text-center text-sm text-stone">
            {t.authGate?.alreadyHaveAccount || "Already have an account?"}{" "}
            <button
              onClick={handleSignUp}
              className="text-gold hover:text-gold/80 underline underline-offset-2 font-medium transition-colors"
            >
              {t.authGate?.logIn || "Log in"}
            </button>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
