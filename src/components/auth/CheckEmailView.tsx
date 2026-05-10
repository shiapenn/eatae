// CheckEmailView
// Post-signup confirmation view shown by AuthModal.
//
// ## Modification Guide
// - Strings come from `t.auth.*` (i18n).
// - Logic lives in `useAuthForm` (parent passes the `restartSignup` callback).
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Mail } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

interface CheckEmailViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  normalizedEmail: string;
  onRestart: () => void;
}

export function CheckEmailView({
  open,
  onOpenChange,
  normalizedEmail,
  onRestart,
}: CheckEmailViewProps) {
  const { t } = useLanguage();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl text-charcoal">
            {t.auth.checkEmail}
          </DialogTitle>
          <DialogDescription className="text-stone">
            {t.auth.verificationSent} <strong className="text-charcoal">{normalizedEmail}</strong>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-4">
          <div className="bg-gold/10 border border-gold/20 rounded-lg p-4 text-center">
            <Mail className="w-12 h-12 text-gold mx-auto mb-3" />
            <p className="text-charcoal text-sm">{t.auth.clickLinkToVerify}</p>
          </div>

          <p className="text-center text-sm text-stone">
            {t.auth.didntReceive}{" "}
            <button
              onClick={onRestart}
              className="text-foreground hover:text-foreground/80 active:text-foreground/70 underline underline-offset-2 font-medium transition-colors"
              type="button"
            >
              {t.auth.tryAgain}
            </button>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
