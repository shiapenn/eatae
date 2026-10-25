import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { toast } from "sonner";
import { useLanguage } from "@/i18n/LanguageContext";
import { signupRedirect } from "../../supabase/functions/_shared/public-site";

export type AuthMode = "signin" | "signup";
export type AuthStep = "email" | "password" | "check-email";

interface UseAuthFormOptions {
  open: boolean;
  defaultMode: AuthMode;
  onClose: () => void;
}

/**
 * Encapsulates auth form state, validation, and Supabase calls.
 * Keeps AuthModal purely presentational.
 */
export function useAuthForm({ open, defaultMode, onClose }: UseAuthFormOptions) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [step, setStep] = useState<AuthStep>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingEmail] = useState(false);

  const hasMinLength = password.length >= 8;
  const hasNumber = /\d/.test(password);
  const isPasswordValid = hasMinLength && hasNumber;
  const normalizedEmail = email.trim().toLowerCase();

  useEffect(() => {
    if (!open) return;
    setMode(defaultMode);
    setStep("email");
    setEmail("");
    setPassword("");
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

  const handleGoogleAuth = async () => {
    setLoading(true);
    try {
      const { error } = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
      });
      if (error) toast.error(error.message);
    } catch {
      toast.error(t.messages.googleSignInFailed);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailContinue = (e: React.FormEvent) => {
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
    setStep("password");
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
      const { error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: { emailRedirectTo: signupRedirect(window.location.origin) },
      });
      if (error) {
        toast.error(error.message);
        return;
      }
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
  };

  const switchMode = () => {
    setMode(mode === "signin" ? "signup" : "signin");
    setStep("email");
    setPassword("");
  };

  const restartSignup = () => {
    setStep("email");
    setMode("signup");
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
    hasMinLength,
    hasNumber,
    isPasswordValid,
    normalizedEmail,
    handleGoogleAuth,
    handleEmailContinue,
    handleSignIn,
    handleSignUp,
    handleForgotPassword,
    handleEditEmail,
    switchMode,
    restartSignup,
  };
}
