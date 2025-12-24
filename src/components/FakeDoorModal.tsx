import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Sparkles, ChefHat, FileDown, CheckCircle } from 'lucide-react';

type FeatureType = 'recipe' | 'pdf';

interface FakeDoorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  feature: FeatureType;
  sourceMenuId?: string;
  onSaveInstead?: () => void;
}

const FEATURE_CONTENT: Record<FeatureType, {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  benefits: string[];
}> = {
  recipe: {
    title: "Chef's Full Recipe",
    subtitle: "Love what you see?",
    icon: <ChefHat className="w-8 h-8 text-gold" />,
    benefits: [
      "Ingredient specs with precise measurements",
      "Technique chains & step-by-step instructions",
      "Plating logic & presentation guides",
      "Export-ready PDF templates",
    ],
  },
  pdf: {
    title: "Export Full PDF",
    subtitle: "Love what you see?",
    icon: <FileDown className="w-8 h-8 text-gold" />,
    benefits: [
      "Complete menu with all dishes",
      "Cost breakdown per person",
      "Chef's Notes & pairing suggestions",
      "Multiple elegant A4 templates",
    ],
  },
};

export function FakeDoorModal({ open, onOpenChange, feature, sourceMenuId, onSaveInstead }: FakeDoorModalProps) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');

  const content = FEATURE_CONTENT[feature];
  const storageKey = `waitlist_${feature}`;

  // Check localStorage on mount to see if user already signed up
  const alreadySignedUp = typeof window !== 'undefined' && localStorage.getItem(storageKey);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      toast.error('Please enter your email');
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      toast.error('Please enter a valid email');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from('waitlist_signups')
        .insert({
          email: normalizedEmail,
          feature,
          source_page: 'menu_output',
          source_menu_id: sourceMenuId || null,
        } as any);

      if (error) {
        // Handle duplicate entry gracefully
        if (error.code === '23505') {
          setSubmitted(true);
          setSubmittedEmail(normalizedEmail);
          localStorage.setItem(storageKey, normalizedEmail);
          toast.success("You're already on the list! We'll notify you soon.");
          return;
        }
        throw error;
      }

      setSubmitted(true);
      setSubmittedEmail(normalizedEmail);
      localStorage.setItem(storageKey, normalizedEmail);
      toast.success("You're on the list! We'll notify you when it's ready.");
    } catch (error) {
      console.error('Error signing up for waitlist:', error);
      toast.error('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setEmail('');
    setSubmitted(false);
    onOpenChange(false);
  };

  const handleSaveInstead = () => {
    handleClose();
    onSaveInstead?.();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="text-center sm:text-center">
          <div className="mx-auto mb-4 w-16 h-16 bg-gold/10 rounded-full flex items-center justify-center">
            {content.icon}
          </div>
          <DialogTitle className="font-serif text-2xl text-charcoal">
            {content.title}
          </DialogTitle>
          <DialogDescription className="text-stone text-base">
            {content.subtitle}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          {/* Benefits list */}
          <ul className="space-y-3">
            {content.benefits.map((benefit, i) => (
              <li key={i} className="flex items-start gap-3 text-sm text-charcoal/80">
                <Sparkles className="w-4 h-4 text-gold flex-shrink-0 mt-0.5" />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>

          {/* Pricing hint */}
          <div className="bg-gold/5 border border-gold/20 rounded-lg p-4 text-center">
            <p className="text-sm text-charcoal font-medium mb-1">
              {'\u2022'} Early Access: $5/month
            </p>
            <p className="text-xs text-stone">
              {'\u2022'} First 100 free for life
            </p>
          </div>

          {alreadySignedUp || submitted ? (
            <div className="text-center py-4">
              <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-3" />
              <p className="text-charcoal font-medium">Confirmed!</p>
              <p className="text-sm text-stone mt-1">
                We've added <span className="font-medium text-charcoal">{submittedEmail || alreadySignedUp}</span> to the waitlist for {content.title}.
              </p>
              <Button 
                variant="hero" 
                className="mt-4 w-full" 
                onClick={handleClose}
              >
                Continue
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                disabled={loading}
                autoComplete="email"
              />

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
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    Notify Me
                  </>
                )}
              </Button>
            </form>
          )}

          {!submitted && onSaveInstead && (
            <button
              type="button"
              onClick={handleSaveInstead}
              className="w-full text-center text-sm text-stone hover:text-charcoal transition-colors py-2"
            >
              No thanks, just save my menu
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
