import { useState } from 'react';
import { X, Clock, Users, ChefHat, Lock, Loader2, CheckCircle, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dish } from '@/types/menu';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import { RecipeSafetyBanner } from '@/components/legal';

interface RecipeTeaserModalProps {
  dish: Dish;
  onClose: () => void;
  sourceMenuId?: string;
}

export function RecipeTeaserModal({ dish, onClose, sourceMenuId }: RecipeTeaserModalProps) {
  const { user, waitlistStatus, waitlistIntent, refetchWaitlistStatus } = useAuth();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  
  // Note: localStorage is only used to pre-fill email, NOT to show "already signed up" state
  // The "subscribed" state comes from the user's profile in the database
  const storageKey = 'waitlist_recipe';

  // Check if logged-in user has already subscribed to waitlist (from database, not localStorage)
  const isUserSubscribed = user && waitlistStatus === 'subscribed';
  const hasRecipeIntent = waitlistIntent?.includes('recipe');

  if (!dish.recipe) return null;

  // Get first 1-2 steps as teaser
  const teaserSteps = dish.recipe.steps.slice(0, 2);
  
  // Generate a technique code from the recipe
  const generateTechniqueCode = () => {
    const steps = dish.recipe?.steps || [];
    const temps = steps.join(' ').match(/\d+\u00B0[CF]/g)?.[0] || '';
    const times = steps.join(' ').match(/\d+\s*(?:minutes?|hours?|mins?|hrs?)/gi)?.[0] || '';
    
    // Detect cooking method
    const methods = ['sous vide', 'braise', 'steam', 'roast', 'sear', 'simmer', 'grill', 'fry', 'bake'];
    const foundMethod = methods.find(m => steps.join(' ').toLowerCase().includes(m));
    
    if (foundMethod && (temps || times)) {
      const methodName = foundMethod.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('');
      return `${methodName}(${[temps, times].filter(Boolean).join(', ')}...)`;
    }
    return null;
  };

  const techniqueCode = generateTechniqueCode();

  const updateUserWaitlistStatus = async (intent: string) => {
    if (!user) return;

    const currentIntent = waitlistIntent || [];
    const newIntent = currentIntent.includes(intent) ? currentIntent : [...currentIntent, intent];

    const { error } = await supabase
      .from('profiles')
      .update({
        waitlist_status: 'subscribed',
        waitlist_intent: newIntent,
        first_waitlist_submitted_at: waitlistStatus !== 'subscribed' ? new Date().toISOString() : undefined,
      })
      .eq('user_id', user.id);

    if (!error) {
      await refetchWaitlistStatus();
    }

    return error;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      toast.error('Please enter your email');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      toast.error('Please enter a valid email');
      return;
    }

    setLoading(true);
    try {
      // Insert into waitlist_signups table
      const { error } = await supabase
        .from('waitlist_signups')
        .insert({
          email: normalizedEmail,
          feature: 'recipe',
          source_page: 'recipe_teaser',
          source_menu_id: sourceMenuId || null,
        } as any);

      if (error) {
        if (error.code === '23505') {
          setSubmitted(true);
          setSubmittedEmail(normalizedEmail);
          localStorage.setItem(storageKey, normalizedEmail);
          
          // Update user profile if logged in
          if (user) {
            await updateUserWaitlistStatus('recipe');
          }
          
          toast.success("You're already on the list!");
          return;
        }
        throw error;
      }

      setSubmitted(true);
      setSubmittedEmail(normalizedEmail);
      localStorage.setItem(storageKey, normalizedEmail);

      // Update user profile if logged in
      if (user) {
        await updateUserWaitlistStatus('recipe');
      }

      toast.success("You're on the list! We'll notify you when it's ready.");
    } catch (error) {
      console.error('Error signing up for waitlist:', error);
      toast.error('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Render subscribed state for logged-in users
  const renderSubscribedState = () => (
    <div className="text-center py-3">
      <div className="flex items-center justify-center gap-2 text-green-600 mb-2">
        <CheckCircle className="w-5 h-5" />
        <span className="font-medium">You're on the list!</span>
      </div>
      <p className="text-sm text-stone">
        Full access coming soon.
      </p>
      {hasRecipeIntent && (
        <p className="text-xs text-gold mt-1">
          {'\u2728'} Early access to full recipes guaranteed.
        </p>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-charcoal/70 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-ivory rounded-xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-hidden animate-fade-up flex flex-col">
        {/* Header - Compact */}
        <div className="sticky top-0 bg-ivory border-b border-stone/10 px-4 sm:px-6 py-3 sm:py-4 flex items-start justify-between gap-3 z-10">
          <div className="flex-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-serif text-charcoal truncate">{dish.name}</h2>
            {dish.nameCn && (
              <p className="text-sm sm:text-base font-serif text-stone truncate">{dish.nameCn}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone hover:text-charcoal transition-colors rounded-full hover:bg-stone/10 flex-shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Safety Banner */}
        <RecipeSafetyBanner />

        {/* Content - Scrollable */}
        <div className="overflow-y-auto flex-1 overscroll-contain">
          <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
            {/* Meta info - Compact row */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-sm">
              {dish.recipe.cookingTime && (
                <div className="flex items-center gap-1.5 text-stone">
                  <Clock className="w-4 h-4 text-gold" />
                  <span>{dish.recipe.cookingTime}</span>
                </div>
              )}
              {dish.recipe.servings && (
                <div className="flex items-center gap-1.5 text-stone">
                  <Users className="w-4 h-4 text-gold" />
                  <span>{dish.recipe.servings}</span>
                </div>
              )}
            </div>

            {/* Intro - More compact */}
            <p className="text-sm sm:text-base text-muted-foreground italic border-l-2 border-gold pl-3 leading-relaxed">
              {dish.intro}
            </p>

            {/* Teaser: First 1-2 steps */}
            <div className="bg-stone/5 rounded-lg p-3 sm:p-4">
              <h3 className="flex items-center gap-2 text-sm font-medium text-charcoal mb-2.5">
                <ChefHat className="w-4 h-4 text-gold" />
                Technique Preview
              </h3>
              <ol className="space-y-2">
                {teaserSteps.map((step, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-gold/10 text-gold text-xs flex items-center justify-center font-medium">
                      {i + 1}
                    </span>
                    <p className="text-xs sm:text-sm text-charcoal/80 leading-relaxed">
                      {step}
                    </p>
                  </li>
                ))}
              </ol>
              
              {/* Technique Code - inline */}
              {techniqueCode && (
                <div className="mt-3 bg-charcoal/5 rounded px-3 py-2 font-mono text-xs text-charcoal/70">
                  <code>{techniqueCode}</code>
                </div>
              )}
              
              {/* Truncation indicator */}
              <p className="text-xs text-stone/70 italic mt-2">
                {'\u2026plus plating logic, pairing, and memory integration.'}
              </p>
            </div>

            {/* Locked Full Recipe Section - More compact */}
            <div className="relative border border-stone/15 rounded-lg overflow-hidden">
              {/* Blurred preview content */}
              <div className="p-4 blur-[2px] pointer-events-none select-none opacity-60">
                <h3 className="text-sm font-medium text-charcoal mb-2">Full Ingredients</h3>
                <div className="grid grid-cols-2 gap-1.5 text-xs text-charcoal/60">
                  <span>{'\u2022'} Premium ingredient 1</span>
                  <span>{'\u2022'} Seasonal element 2</span>
                  <span>{'\u2022'} Aromatic base 3</span>
                  <span>{'\u2022'} House-made component</span>
                </div>
              </div>
              
              {/* Lock overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-ivory via-ivory/95 to-ivory/70 flex flex-col items-center justify-center p-4">
                <Lock className="w-6 h-6 text-gold mb-2" />
                <p className="text-sm text-charcoal font-medium text-center">
                  Full Recipe Coming Soon
                </p>
                <p className="text-xs text-stone text-center mt-1 max-w-[200px]">
                  Ingredients, technique chains, and plating logic
                </p>
              </div>
            </div>

            {/* Waitlist signup - Compact */}
            <div className={cn(
              "rounded-lg p-3 sm:p-4",
              isUserSubscribed ? "bg-green-50 border border-green-200" : "bg-gold/5 border border-gold/20"
            )}>
              {isUserSubscribed ? (
                renderSubscribedState()
              ) : (
                <>
                  {/* Pricing - Horizontal */}
                  <div className="flex items-center justify-center gap-4 text-sm mb-3">
                    <span className="text-charcoal font-medium">
                      <Sparkles className="w-3.5 h-3.5 inline mr-1 text-gold" />
                      Early Access: $5/mo
                    </span>
                    <span className="text-stone text-xs">
                      First 100 free for life
                    </span>
                  </div>

                  {submitted ? (
                    <div className="text-center py-2">
                      <div className="flex items-center justify-center gap-2 text-green-600 mb-1">
                        <CheckCircle className="w-5 h-5" />
                        <span className="font-medium text-sm">Confirmed!</span>
                      </div>
                      <p className="text-xs text-stone">
                        Added <span className="font-medium text-charcoal">{submittedEmail}</span> to waitlist.
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
                      <Input
                        type="email"
                        placeholder="your@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="flex-1 h-10 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20 text-sm"
                        disabled={loading}
                        autoComplete="email"
                      />
                      <Button 
                        type="submit" 
                        variant="hero"
                        className="h-10 px-4 text-sm" 
                        disabled={loading}
                      >
                        {loading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 mr-1.5" />
                            Reserve Spot
                          </>
                        )}
                      </Button>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer - Compact */}
        <div className="sticky bottom-0 bg-ivory border-t border-stone/10 px-4 sm:px-6 py-3">
          <Button 
            variant="outline" 
            onClick={onClose} 
            className="w-full h-10 border-stone/20 hover:border-gold text-sm"
          >
            Continue to Menu
          </Button>
        </div>
      </div>
    </div>
  );
}
