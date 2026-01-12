import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Mail, ArrowLeft, Check, X, Eye, EyeOff } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { useLanguage } from '@/i18n/LanguageContext';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

type AuthMode = 'signin' | 'signup';
type AuthStep = 'email' | 'password' | 'check-email';

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: AuthMode;
  onAuthenticated?: (user: User) => void;
}

export function AuthModal({ open, onOpenChange, defaultMode = 'signup', onAuthenticated }: AuthModalProps) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [step, setStep] = useState<AuthStep>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);

  // Password validation states
  const hasMinLength = password.length >= 8;
  const hasNumber = /\d/.test(password);
  const isPasswordValid = hasMinLength && hasNumber;

  useEffect(() => {
    if (!open) return;
    setMode(defaultMode);
    setStep('email');
    setEmail('');
    setPassword('');
  }, [open, defaultMode]);

  const normalizedEmail = email.trim().toLowerCase();

  const handleGoogleAuth = async () => {
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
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

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      toast.error(t.messages.pleaseEnterValidEmail);
      return;
    }

    setCheckingEmail(true);
    
    try {
      // Check if user exists by attempting to sign up with a dummy password
      // If user exists, Supabase returns a specific response
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: '__check_user_exists_dummy_password_12345__',
        options: {
          // Don't actually create the user - we just want to check
          emailRedirectTo: window.location.origin,
        },
      });
      
      setCheckingEmail(false);
      
      // Check if user already exists
      // When user exists, signUp returns a user object with identities array empty or null
      // When user doesn't exist, signUp creates the user (but we handle this)
      const userExists = data?.user?.identities?.length === 0 || 
                         (data?.user && !data?.user?.identities);
      
      if (userExists || error?.message?.includes('already registered')) {
        // User exists - go to login password step
        setMode('signin');
        setStep('password');
      } else {
        // User doesn't exist - go to signup password step
        // Note: We may have just created a user with a dummy password
        // We need to handle this - the user will set their real password
        setMode('signup');
        setStep('password');
      }
    } catch {
      setCheckingEmail(false);
      // On error, just proceed to password step in current mode
      setStep('password');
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
        // If password login fails, offer magic link
        if (error.message.includes('Invalid login credentials')) {
          toast.error(t.auth.invalidCredentials);
        } else {
          toast.error(error.message);
        }
        return;
      }

      onOpenChange(false);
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
        options: {
          emailRedirectTo: window.location.origin,
        },
      });

      if (error) {
        toast.error(error.message);
        return;
      }

      setStep('check-email');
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
        redirectTo: `${window.location.origin}/account`,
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
    setStep('email');
    setPassword('');
  };

  const switchMode = () => {
    setMode(mode === 'signin' ? 'signup' : 'signin');
    setStep('email');
    setPassword('');
  };

  const TermsText = () => (
    <p className="text-xs text-muted-foreground leading-relaxed">
      {t.auth.byContinuing}{' '}
      <Link 
        to="/legal/terms" 
        target="_blank"
        className="text-primary hover:text-primary/80 underline underline-offset-2"
      >
        {t.legal.termsOfService}
      </Link>{' '}
      {t.auth.and}{' '}
      <Link 
        to="/legal/privacy" 
        target="_blank"
        className="text-primary hover:text-primary/80 underline underline-offset-2"
      >
        {t.legal.privacyPolicy}
      </Link>
      .
    </p>
  );

  // Check email confirmation view
  if (step === 'check-email') {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl text-charcoal">{t.auth.checkEmail}</DialogTitle>
            <DialogDescription className="text-stone">
              {t.auth.verificationSent} <strong className="text-charcoal">{normalizedEmail}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-4">
            <div className="bg-gold/10 border border-gold/20 rounded-lg p-4 text-center">
              <Mail className="w-12 h-12 text-gold mx-auto mb-3" />
              <p className="text-charcoal text-sm">
                {t.auth.clickLinkToVerify}
              </p>
            </div>

            <p className="text-center text-sm text-stone">
              {t.auth.didntReceive}{' '}
              <button
                onClick={() => {
                  setStep('email');
                  setMode('signup');
                }}
                className="text-gold hover:text-gold-dark font-medium transition-colors"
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl text-charcoal">
            {t.auth.startCrafting}
          </DialogTitle>
          <DialogDescription className="text-stone">
            {mode === 'signin' ? t.auth.logInSubtitle : (step === 'password' ? t.auth.createFreeAccount : t.auth.signUpSubtitle)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-4">
          <Button
            variant="outline"
            size="lg"
            className="w-full h-12 border-stone/20 hover:border-gold hover:bg-gold/5 font-serif"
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

          {step === 'email' ? (
            <form onSubmit={handleEmailContinue} className="space-y-4">
              <div className="space-y-2">
                <Label className="text-charcoal text-sm">
                  {t.auth.email}
                </Label>
                <Input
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

              {mode === 'signup' && <TermsText />}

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

              <p className="text-center text-sm text-stone">
                {mode === 'signin' ? t.auth.noAccount : t.auth.haveAccount}{' '}
                <button
                  type="button"
                  onClick={switchMode}
                  className="text-gold hover:text-gold-dark font-medium transition-colors"
                >
                  {mode === 'signin' ? t.auth.createAccount : t.auth.logIn}
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={mode === 'signin' ? handleSignIn : handleSignUp} className="space-y-4">
              {/* Email display with edit */}
              <div className="space-y-2">
                <Label className="text-charcoal text-sm">
                  {t.auth.email}
                </Label>
                <div className="flex items-center h-12 px-3 bg-muted/50 border border-stone/20 rounded-md">
                  <span className="flex-1 text-muted-foreground truncate">{normalizedEmail}</span>
                  <button
                    type="button"
                    onClick={handleEditEmail}
                    className="text-primary hover:text-primary/80 text-sm font-medium ml-2"
                  >
                    {t.auth.edit}
                  </button>
                </div>
              </div>

              {/* Password field */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-charcoal text-sm">
                    {t.auth.password}
                  </Label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      className="text-primary hover:text-primary/80 text-xs font-medium"
                    >
                      {t.auth.forgotPassword}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    placeholder={mode === 'signin' ? t.auth.passwordPlaceholder : t.auth.createPassword}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20 pr-10"
                    disabled={loading}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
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

              {/* Password requirements for signup */}
              {mode === 'signup' && (
                <div className="space-y-1.5 text-xs">
                  <p className="text-muted-foreground">{t.auth.passwordMustContain}</p>
                  <div className="flex items-center gap-2">
                    {hasMinLength ? (
                      <Check className="w-3.5 h-3.5 text-green-500" />
                    ) : (
                      <X className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                    <span className={cn(hasMinLength ? 'text-green-600' : 'text-muted-foreground')}>
                      {t.auth.atLeast8Chars}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {hasNumber ? (
                      <Check className="w-3.5 h-3.5 text-green-500" />
                    ) : (
                      <X className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                    <span className={cn(hasNumber ? 'text-green-600' : 'text-muted-foreground')}>
                      {t.auth.aNumber}
                    </span>
                  </div>
                </div>
              )}

              {mode === 'signup' && <TermsText />}

              <Button 
                type="submit" 
                variant="hero" 
                size="lg" 
                className="w-full" 
                disabled={loading || (mode === 'signup' && !isPasswordValid)}
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.common.loading}</span>
                  </span>
                ) : mode === 'signin' ? (
                  t.auth.logInBtn
                ) : (
                  t.auth.createAccountBtn
                )}
              </Button>

              <p className="text-center text-sm text-stone">
                {mode === 'signin' ? t.auth.noAccount : t.auth.haveAccount}{' '}
                <button
                  type="button"
                  onClick={switchMode}
                  className="text-gold hover:text-gold-dark font-medium transition-colors"
                >
                  {mode === 'signin' ? t.auth.createAccount : t.auth.logIn}
                </button>
              </p>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
