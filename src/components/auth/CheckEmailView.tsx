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
import { Notification } from "@/components/ui/alert";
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
          <Notification variant="info">{t.auth.clickLinkToVerify}</Notification>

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
