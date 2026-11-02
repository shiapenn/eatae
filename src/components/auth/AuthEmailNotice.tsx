// AuthEmailNotice
// Inline notice for the auth email step (account exists, no account, unconfirmed, provider,
// rate limited, unavailable). Informational, never an error style.
//
// ## Modification Guide
// - Copy: `t.auth.notices.<key>` in the locale files; keys come from `AuthNotice`.
// - Visuals: shared Alert component + semantic tokens only.
// - Actions are passed in by AuthModal; logic lives in `useAuthForm`.
import { Notification } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import type { AuthNotice } from "@/lib/emailStatus";

interface AuthEmailNoticeProps {
  notice: AuthNotice;
  loading: boolean;
  onResend: () => void;
  onGoogle: () => void;
}

export function AuthEmailNotice({ notice, loading, onResend, onGoogle }: AuthEmailNoticeProps) {
  const { t } = useLanguage();
  const action =
    notice === "unconfirmed" || notice === "resendFailed"
      ? { label: t.auth.notices.resendConfirmation, onClick: onResend }
      : notice === "providerGoogle"
        ? { label: t.auth.continueWithGoogle, onClick: onGoogle }
        : null;

  return (
    <Notification
      data-testid="auth-email-notice"
      data-notice={notice}
      actions={
        action && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={action.onClick}
            disabled={loading}
          >
            {action.label}
          </Button>
        )
      }
    >
      {t.auth.notices[notice]}
    </Notification>
  );
}
