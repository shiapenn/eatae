import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { toast } from "sonner";
import { useLanguage } from "@/i18n/LanguageContext";
import { signupRedirect } from "../../supabase/functions/_shared/public-site";
import {
  decideEmailStep,
  lookupEmailStatus,
  type AuthMode,
  type AuthNotice,
  type EmailLookup,
} from "@/lib/emailStatus";

export type { AuthMode } from "@/lib/emailStatus";
export type AuthStep = "email" | "password" | "check-email";

interface UseAuthFormOptions {
  open: boolean;
  defaultMode: AuthMode;
  onClose: () => void;
  redirectUri?: string;
}

/**
 * Encapsulates auth form state, validation, and auth calls.
 * Keeps AuthModal purely presentational.
 *
 * ## Modification Guide
 * - The Continue step asks `check-email-status` once per email (cached for this dialog) and
 *   follows `decideEmailStep`; sign-up/sign-in themselves always go through the auth service.
 * - Notices are keys of `t.auth.notices`, rendered by AuthEmailNotice.
 */
export function useAuthForm({ open, defaultMode, onClose, redirectUri }: UseAuthFormOptions) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [step, setStep] = useState<AuthStep>("email");
  const [email, setEmailValue] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [notice, setNotice] = useState<AuthNotice | null>(null);
  const lookupCache = useRef<{ email: string; lookup: EmailLookup } | null>(null);

  const hasMinLength = password.length >= 8;
  const hasNumber = /\d/.test(password);
  const isPasswordValid = hasMinLength && hasNumber;
  const normalizedEmail = email.trim().toLowerCase();

  useEffect(() => {
    if (!open) return;
    setMode(defaultMode);
    setStep("email");
    setEmailValue("");
    setPassword("");
    setNotice(null);
    lookupCache.current = null;
  }, [open, defaultMode]);

  useEffect(() => {
    if (!open) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) onClose();
    });
    return () => subscription.unsubscribe();
  }, [open, onClose]);

  const setEmail = (value: string) => {
    setEmailValue(value);
    setNotice(null);
  };

  const handleGoogleAuth = async () => {
    setLoading(true);
    try {
      const { error } = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: redirectUri ?? window.location.origin,
      });
      if (error) toast.error(error.message);
    } catch {
      toast.error(t.messages.googleSignInFailed);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizedEmail) {
      toast.error(t.messages.pleaseEnterEmail);
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      toast.error(t.messages.pleaseEnterValidEmail);
      return;
    }
    // Only definitive statuses are cached; outages and limits are re-asked next time.
    let lookup = lookupCache.current?.email === normalizedEmail ? lookupCache.current.lookup : null;
    if (!lookup) {
      setCheckingEmail(true);
      try {
        lookup = await lookupEmailStatus(normalizedEmail);
      } finally {
        setCheckingEmail(false);
      }
      lookupCache.current = lookup.kind === "status" ? { email: normalizedEmail, lookup } : null;
    }
    const next = decideEmailStep(mode, lookup);
    setMode(next.mode);
    setStep(next.step);
    setNotice(next.notice);
    setPassword("");
  };

  const handleResendConfirmation = async () => {
    setLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: normalizedEmail,
        options: { emailRedirectTo: signupRedirect(window.location.origin) },
      });
      if (error) {
        setNotice("resendFailed");
        return;
      }
      setNotice(null);
      setStep("check-email");
    } catch {
      setNotice("resendFailed");
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      toast.error(t.auth.enterPassword);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (error) {
        if (error.message.includes("Invalid login credentials")) {
          toast.error(t.auth.invalidCredentials);
        } else if (/email not confirmed/i.test(error.message)) {
          setStep("email");
          setNotice("unconfirmed");
        } else {
          toast.error(error.message);
        }
        return;
      }
      onClose();
    } catch {
      toast.error(t.messages.somethingWentWrong);
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPasswordValid) {
      toast.error(t.auth.passwordRequirements);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: { emailRedirectTo: signupRedirect(window.location.origin) },
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      // The auth service answers an existing confirmed email with an identity-less user.
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setMode("signin");
        setStep("email");
        setPassword("");
        setNotice("accountExists");
        return;
      }
      setNotice(null);
      setStep("check-email");
    } catch {
      toast.error(t.messages.somethingWentWrong);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!normalizedEmail) {
      toast.error(t.messages.pleaseEnterEmail);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: `${window.location.origin}/account/settings`,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t.auth.passwordResetSent);
    } catch {
      toast.error(t.messages.somethingWentWrong);
    } finally {
      setLoading(false);
    }
  };

  const handleEditEmail = () => {
    setStep("email");
    setPassword("");
    setNotice(null);
  };

  const switchMode = () => {
    setMode(mode === "signin" ? "signup" : "signin");
    setStep("email");
    setPassword("");
    setNotice(null);
  };

  const restartSignup = () => {
    setStep("email");
    setMode("signup");
    setNotice(null);
  };

  return {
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
  };
}
