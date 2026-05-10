// PasswordStepForm
// Password capture step shown by AuthModal once an email has been validated.
//
// ## Modification Guide
// - All auth side-effects live in `useAuthForm`; this component only renders
//   inputs and forwards events.
// - Visual tokens follow the project's semantic Tailwind classes.
import type { FormEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Check, X, Eye, EyeOff } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";
import type { AuthMode } from "@/hooks/useAuthForm";

interface PasswordStepFormProps {
  mode: AuthMode;
  normalizedEmail: string;
  password: string;
  setPassword: (value: string) => void;
  showPassword: boolean;
  setShowPassword: (value: boolean) => void;
  loading: boolean;
  hasMinLength: boolean;
  hasNumber: boolean;
  isPasswordValid: boolean;
  onSubmit: (e: FormEvent) => void;
  onEditEmail: () => void;
  onForgotPassword: () => void;
  onSwitchMode: () => void;
  termsSlot?: ReactNode;
}

export function PasswordStepForm({
  mode,
  normalizedEmail,
  password,
  setPassword,
  showPassword,
  setShowPassword,
  loading,
  hasMinLength,
  hasNumber,
  isPasswordValid,
  onSubmit,
  onEditEmail,
  onForgotPassword,
  onSwitchMode,
  termsSlot,
}: PasswordStepFormProps) {
  const { t } = useLanguage();

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label className="text-charcoal text-sm">{t.auth.email}</Label>
        <div className="flex items-center h-12 px-3 bg-muted/50 border border-stone/20 rounded-md">
          <span className="flex-1 text-muted-foreground truncate">{normalizedEmail}</span>
          <button
            type="button"
            onClick={onEditEmail}
            className="text-foreground hover:text-foreground/80 active:text-foreground/70 underline text-sm font-medium ml-2"
          >
            {t.auth.edit}
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-charcoal text-sm">{t.auth.password}</Label>
          {mode === "signin" && (
            <button
              type="button"
              onClick={onForgotPassword}
              className="text-foreground hover:text-foreground/80 active:text-foreground/70 underline text-xs font-medium"
            >
              {t.auth.forgotPassword}
            </button>
          )}
        </div>
        <div className="relative">
          <Input
            type={showPassword ? "text" : "password"}
            placeholder={mode === "signin" ? t.auth.passwordPlaceholder : t.auth.createPassword}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20 pr-10"
            disabled={loading}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            autoFocus
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {mode === "signup" && (
        <div className="space-y-1.5 text-xs">
          <p className="text-muted-foreground">{t.auth.passwordMustContain}</p>
          <div className="flex items-center gap-2">
            {hasMinLength ? (
              <Check className="w-3.5 h-3.5 text-success" />
            ) : (
              <X className="w-3.5 h-3.5 text-muted-foreground" />
            )}
            <span className={cn(hasMinLength ? "text-success" : "text-muted-foreground")}>
              {t.auth.atLeast8Chars}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {hasNumber ? (
              <Check className="w-3.5 h-3.5 text-success" />
            ) : (
              <X className="w-3.5 h-3.5 text-muted-foreground" />
            )}
            <span className={cn(hasNumber ? "text-success" : "text-muted-foreground")}>
              {t.auth.aNumber}
            </span>
          </div>
        </div>
      )}

      {mode === "signup" && termsSlot}

      <Button
        type="submit"
        variant="hero"
        size="lg"
        className="w-full"
        disabled={loading || (mode === "signup" && !isPasswordValid)}
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{t.common.loading}</span>
          </span>
        ) : mode === "signin" ? (
          t.auth.logInBtn
        ) : (
          t.auth.createAccountBtn
        )}
      </Button>

      <p className="text-center text-sm text-stone">
        {mode === "signin" ? t.auth.noAccount : t.auth.haveAccount}{" "}
        <button
          type="button"
          onClick={onSwitchMode}
          className="text-foreground hover:text-foreground/80 active:text-foreground/70 underline underline-offset-2 font-medium transition-colors"
        >
          {mode === "signin" ? t.auth.createAccount : t.auth.logIn}
        </button>
      </p>
    </form>
  );
}
