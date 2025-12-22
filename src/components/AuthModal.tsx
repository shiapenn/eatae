import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Mail, ArrowLeft } from 'lucide-react';
import type { User } from '@supabase/supabase-js';

type AuthMode = 'magiclink' | 'check-email' | 'forgot';

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: 'signin' | 'signup';
  onAuthenticated?: (user: User) => void;
}

export function AuthModal({ open, onOpenChange, defaultMode = 'signup', onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('magiclink');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode('magiclink');
    setEmail('');
  }, [open, defaultMode]);

  const resetForm = () => {
    setEmail('');
  };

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
      toast.error('Google sign-in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!normalizedEmail) {
      toast.error('Please enter your email');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          emailRedirectTo: window.location.origin,
        },
      });

      if (error) {
        toast.error(error.message);
        return;
      }

      setMode('check-email');
    } catch {
      toast.error('Failed to send magic link');
    } finally {
      setLoading(false);
    }
  };

  // Check email confirmation view
  if (mode === 'check-email') {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl text-charcoal">Check your email</DialogTitle>
            <DialogDescription className="text-stone">
              We sent a magic link to <strong className="text-charcoal">{normalizedEmail}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-4">
            <div className="bg-gold/10 border border-gold/20 rounded-lg p-4 text-center">
              <Mail className="w-12 h-12 text-gold mx-auto mb-3" />
              <p className="text-charcoal text-sm">
                Click the link in your email to sign in. The link will expire in 1 hour.
              </p>
            </div>

            <p className="text-center text-sm text-stone">
              Didn't receive the email? Check your spam folder or{' '}
              <button
                onClick={() => {
                  setMode('magiclink');
                }}
                className="text-gold hover:text-gold-dark font-medium transition-colors"
                type="button"
              >
                try again
              </button>
            </p>

            <button
              type="button"
              onClick={() => setMode('magiclink')}
              className="flex items-center gap-2 text-sm text-stone hover:text-charcoal transition-colors mx-auto"
            >
              <ArrowLeft className="w-4 h-4" />
              Use a different email
            </button>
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
            Sign in to WhatEat
          </DialogTitle>
          <DialogDescription className="text-stone">
            We'll send you a magic link to sign in instantly
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-4">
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

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-stone/20" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-4 text-stone">or continue with email</span>
            </div>
          </div>

          <form onSubmit={handleMagicLink} className="space-y-4">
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
                autoComplete="email"
              />
            </div>

            <Button type="submit" variant="hero" size="lg" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Send magic link'}
            </Button>
          </form>

          <p className="text-center text-xs text-stone">
            No password needed. We'll email you a secure link to sign in.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
