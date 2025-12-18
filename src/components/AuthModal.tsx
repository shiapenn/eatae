import { useEffect, useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Mail, Lock } from 'lucide-react';
import { User } from '@supabase/supabase-js';

type AuthMode = 'signin' | 'signup';

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: AuthMode;
  onAuthenticated?: (user: User) => void;
}

export function AuthModal({ open, onOpenChange, defaultMode = 'signup', onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const pendingAuthRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setMode(defaultMode);
    setEmail('');
    setPassword('');
  }, [open, defaultMode]);

  // Listen for auth state changes (for OAuth popup completion)
  useEffect(() => {
    if (!open) return;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session?.user && pendingAuthRef.current) {
        pendingAuthRef.current = false;
        toast.success('Welcome!');
        onOpenChange(false);
        onAuthenticated?.(session.user);
      }
    });

    return () => subscription.unsubscribe();
  }, [open, onOpenChange, onAuthenticated]);

  const resetForm = () => {
    setEmail('');
    setPassword('');
  };

  const handleGoogleAuth = async () => {
    setLoading(true);
    pendingAuthRef.current = true;
    try {
      const redirectTo = window.location.origin;

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true, // Always skip so we can open in popup
        },
      });

      if (error) {
        pendingAuthRef.current = false;
        toast.error(error.message);
        return;
      }

      if (data?.url) {
        // Open OAuth in a popup to avoid iframe blocking
        const width = 500;
        const height = 600;
        const left = window.screenX + (window.outerWidth - width) / 2;
        const top = window.screenY + (window.outerHeight - height) / 2;
        const popup = window.open(
          data.url,
          'google-oauth',
          `width=${width},height=${height},left=${left},top=${top},popup=yes`
        );

        if (!popup) {
          pendingAuthRef.current = false;
          toast.error('Popup blocked. Please allow popups and try again.');
        }
      }
    } catch {
      pendingAuthRef.current = false;
      toast.error('Google sign-in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!email || !password) {
      toast.error('Please enter both email and password');
      return;
    }

    if (password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/`,
          },
        });
        
        if (error) {
          if (error.message.includes('already registered')) {
            toast.error('This email is already registered. Please sign in instead.');
          } else {
            toast.error(error.message);
          }
        } else if (data.user) {
          toast.success('Account created! You can now use WhatEat.');
          resetForm();
          onOpenChange(false);
          onAuthenticated?.(data.user);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        
        if (error) {
          if (error.message.includes('Invalid login credentials')) {
            toast.error('Invalid email or password');
          } else {
            toast.error(error.message);
          }
        } else if (data.user) {
          toast.success('Welcome back!');
          resetForm();
          onOpenChange(false);
          onAuthenticated?.(data.user);
        }
      }
    } catch (error) {
      toast.error('An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleModeSwitch = () => {
    setMode(mode === 'signin' ? 'signup' : 'signin');
    resetForm();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl text-charcoal">
            {mode === 'signin' ? 'Welcome back' : 'Create an account'}
          </DialogTitle>
          <DialogDescription className="text-stone">
            {mode === 'signin' 
              ? 'Sign in to access your menus' 
              : 'Get started with WhatEat'}
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 pt-4">
          {/* Google Auth */}
          <Button
            variant="outline"
            size="lg"
            className="w-full h-12 border-stone/20 hover:border-gold hover:bg-gold/5"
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
            Continue with Google
          </Button>
          
          {/* Divider */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-stone/20" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-4 text-stone">or continue with email</span>
            </div>
          </div>

          {/* Email/Password Form */}
          <form onSubmit={handleEmailAuth} className="space-y-4">
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-charcoal text-sm">
                <Mail className="w-4 h-4 text-gold" />
                Email
              </Label>
              <Input
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                disabled={loading}
              />
            </div>
            
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-charcoal text-sm">
                <Lock className="w-4 h-4 text-gold" />
                Password
              </Label>
              <Input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                disabled={loading}
                minLength={6}
              />
            </div>
            
            <Button
              type="submit"
              variant="hero"
              size="lg"
              className="w-full"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                mode === 'signin' ? 'Sign in' : 'Create account'
              )}
            </Button>
          </form>

          {/* Toggle mode */}
          <p className="text-center text-sm text-stone">
            {mode === 'signin' ? "Don't have an account? " : "Already have an account? "}
            <button
              onClick={handleModeSwitch}
              className="text-gold hover:text-gold-dark font-medium transition-colors"
              type="button"
            >
              {mode === 'signin' ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
