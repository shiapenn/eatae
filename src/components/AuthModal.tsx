// AuthModal
// Top-level auth modal — composes Google sign-in, email lookup, password step,
// and the post-signup "check your email" view. Logic lives in `useAuthForm`.
//
// ## Modification Guide
// - Auth side-effects: `src/hooks/useAuthForm.ts`.
// - Email confirmation view: `src/components/auth/CheckEmailView.tsx`.
// - Password capture form: `src/components/auth/PasswordStepForm.tsx`.
// - Email-step notices: `src/components/auth/AuthEmailNotice.tsx` (decision in `src/lib/emailStatus.ts`).
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Loader2 } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { useLanguage } from "@/i18n/LanguageContext";
import { Link } from "react-router-dom";
import { useAuthForm, type AuthMode } from "@/hooks/useAuthForm";
import { CheckEmailView } from "@/components/auth/CheckEmailView";
import { PasswordStepForm } from "@/components/auth/PasswordStepForm";
import { AuthEmailNotice } from "@/components/auth/AuthEmailNotice";
import { useEffect, useRef } from "react";

// Enhanced messaging context from silent triggers
export interface EnhancedAuthContext {
  hasComplexPreferences?: boolean;
  preferenceCount?: number;
  hasPremiumEquipment?: boolean;
}

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: AuthMode;
  onAuthenticated?: (user: User) => void;
  /** Enhanced context from silent triggers for better messaging */
  enhancedContext?: EnhancedAuthContext;
}

export function AuthModal({
  open,
  onOpenChange,
  defaultMode = "signup",
  onAuthenticated: _onAuthenticated,
  enhancedContext,
}: AuthModalProps) {
  const { t } = useLanguage();
  const form = useAuthForm({
    open,
    defaultMode,
    onClose: () => onOpenChange(false),
  });
  const {
    mode,
    step,
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    setShowPassword,
    loading,
    checkingEmail,
    notice,
    hasMinLength,
    hasNumber,
    isPasswordValid,
    normalizedEmail,
    handleGoogleAuth,
    handleEmailContinue,
    handleResendConfirmation,
    handleSignIn,
    handleSignUp,
    handleForgotPassword,
    handleEditEmail,
    switchMode,
    restartSignup,
  } = form;

  const emailRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open && step === "email" && !checkingEmail) emailRef.current?.focus();
  }, [open, mode, notice, step, checkingEmail]);
  const emailNotice = notice ? (
    <AuthEmailNotice
      notice={notice}
      loading={loading}
      onResend={handleResendConfirmation}
      onGoogle={handleGoogleAuth}
    />
  ) : null;

  const getEnhancedTitle = () => {
    if (enhancedContext?.hasPremiumEquipment) {
      return t.auth.enhancedEquipmentTitle || t.auth.startCrafting;
    }
    if (enhancedContext?.hasComplexPreferences) {
      return t.auth.enhancedDietaryTitle || t.auth.startCrafting;
    }
    return t.auth.startCrafting;
  };

  const getEnhancedSubtitle = () => {
    if (mode === "signin") return t.auth.logInSubtitle;
    if (step === "password") return t.auth.createFreeAccount;
    if (enhancedContext?.hasPremiumEquipment) {
      return t.auth.enhancedEquipmentSubtitle || t.auth.signUpSubtitle;
    }
    if (enhancedContext?.hasComplexPreferences) {
      return t.auth.enhancedDietarySubtitle || t.auth.signUpSubtitle;
    }
    return t.auth.signUpSubtitle;
  };

  const TermsText = () => (
    <p className="text-xs text-muted-foreground leading-relaxed">
      {t.auth.byContinuing}{" "}
      <Link
        to="/legal/terms"
        target="_blank"
        className="text-primary hover:text-primary/80 active:text-primary/70 underline underline-offset-2"
      >
        {t.legal.termsOfService}
      </Link>{" "}
      {t.auth.and}{" "}
      <Link
        to="/legal/privacy"
        target="_blank"
        className="text-primary hover:text-primary/80 active:text-primary/70 underline underline-offset-2"
      >
        {t.legal.privacyPolicy}
      </Link>
      .
    </p>
  );

  if (step === "check-email") {
    return (
      <CheckEmailView
        open={open}
        onOpenChange={onOpenChange}
        normalizedEmail={normalizedEmail}
        onRestart={restartSignup}
      />
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl text-charcoal">
            {getEnhancedTitle()}
          </DialogTitle>
          <DialogDescription className="text-stone">{getEnhancedSubtitle()}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Button
            variant="outline"
            size="lg"
            className="w-full h-12 border-stone/20 hover:border-gold active:border-gold/70 hover:bg-gold/5 active:bg-gold/10 font-serif"
            onClick={handleGoogleAuth}
            disabled={loading}
          >
            <svg className="w-5 h-5 mr-2" viewBox="0 0 24 24">
              <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            {t.auth.continueWithGoogle}
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-stone/20" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-4 text-stone">{t.auth.or}</span>
            </div>
          </div>

          {step === "email" ? (
            <form onSubmit={handleEmailContinue} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="auth-email" className="text-charcoal text-sm">
                  {t.auth.email}
                </Label>
                <Input
                  ref={emailRef}
                  id="auth-email"
                  aria-describedby={notice ? "auth-email-status" : undefined}
                  type="email"
                  placeholder={t.auth.emailPlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                  disabled={loading || checkingEmail}
                  autoComplete="email"
                  autoFocus
                />
              </div>
              {emailNotice && <div id="auth-email-status">{emailNotice}</div>}

              <Button
                type="submit"
                variant="hero"
                size="lg"
                className="w-full"
                disabled={loading || checkingEmail}
              >
                {checkingEmail ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.common.loading}</span>
                  </span>
                ) : (
                  t.auth.continue
                )}
              </Button>

              {mode === "signup" && <TermsText />}

              <p className="text-center text-sm text-stone">
                {mode === "signin" ? t.auth.noAccount : t.auth.haveAccount}{" "}
                <button
                  type="button"
                  onClick={switchMode}
                  className="text-foreground hover:text-foreground/80 active:text-foreground/70 underline underline-offset-2 font-medium transition-colors"
                >
                  {mode === "signin" ? t.auth.createAccount : t.auth.logIn}
                </button>
              </p>
            </form>
          ) : (
            <>
              {emailNotice}
              <PasswordStepForm
                mode={mode}
                normalizedEmail={normalizedEmail}
                password={password}
                setPassword={setPassword}
                showPassword={showPassword}
                setShowPassword={setShowPassword}
                loading={loading}
                hasMinLength={hasMinLength}
                hasNumber={hasNumber}
                isPasswordValid={isPasswordValid}
                onSubmit={mode === "signin" ? handleSignIn : handleSignUp}
                onEditEmail={handleEditEmail}
                onForgotPassword={handleForgotPassword}
                onSwitchMode={switchMode}
                termsSlot={<TermsText />}
              />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
