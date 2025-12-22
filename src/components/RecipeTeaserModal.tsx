import { useState } from 'react';
import { X, Clock, Users, ChefHat, Lock, Loader2, CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dish } from '@/types/menu';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';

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
  
  const storageKey = 'waitlist_recipe';
  const alreadySignedUp = typeof window !== 'undefined' && localStorage.getItem(storageKey);

  // Check if logged-in user has already subscribed to waitlist
  const isUserSubscribed = user && waitlistStatus === 'subscribed';
  const hasRecipeIntent = waitlistIntent?.includes('recipe');

  if (!dish.recipe) return null;

  // Get first 1-2 steps as teaser
  const teaserSteps = dish.recipe.steps.slice(0, 2);
  
  // Generate a technique code from the recipe
  const generateTechniqueCode = () => {
    const steps = dish.recipe?.steps || [];
    const temps = steps.join(' ').match(/\d+°[CF]/g)?.[0] || '';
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
    <div className="text-center py-4">
      <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-3" />
      <p className="text-charcoal font-medium">You're on the list!</p>
      <p className="text-sm text-stone mt-1">
        Full access coming soon.
      </p>
      {hasRecipeIntent && (
        <p className="text-xs text-gold mt-2">
          ✨ As a founding user, you'll get early access to full recipes.
        </p>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-charcoal/70 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-ivory rounded-lg shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden animate-fade-up">
        {/* Header */}
        <div className="sticky top-0 bg-ivory border-b border-stone/10 px-6 py-4 flex items-start justify-between">
          <div>
            <h2 className="text-2xl font-serif text-charcoal">{dish.name}</h2>
            {dish.nameCn && (
              <p className="text-lg font-serif text-stone">{dish.nameCn}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone hover:text-charcoal transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto max-h-[calc(90vh-80px)] p-6 space-y-6">
          {/* Meta info */}
          <div className="flex flex-wrap gap-4 text-sm">
            {dish.recipe.cookingTime && (
              <div className="flex items-center gap-2 text-stone">
                <Clock className="w-4 h-4 text-gold" />
                <span>{dish.recipe.cookingTime}</span>
              </div>
            )}
            {dish.recipe.servings && (
              <div className="flex items-center gap-2 text-stone">
                <Users className="w-4 h-4 text-gold" />
                <span>{dish.recipe.servings}</span>
              </div>
            )}
          </div>

          {/* Intro - Full 4-element narrative */}
          <p className="text-muted-foreground italic border-l-2 border-gold pl-4">
            {dish.intro}
          </p>

          {/* Teaser: First 1-2 steps */}
          <div>
            <h3 className="flex items-center gap-2 text-lg font-serif text-charcoal mb-3">
              <ChefHat className="w-5 h-5 text-gold" />
              Technique Preview
            </h3>
            <ol className="space-y-3">
              {teaserSteps.map((step, i) => (
                <li key={i} className="flex gap-4">
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gold/10 text-gold text-sm flex items-center justify-center font-medium">
                    {i + 1}
                  </span>
                  <p className="text-sm text-charcoal/80 leading-relaxed pt-0.5">
                    {step}
                  </p>
                </li>
              ))}
            </ol>
          </div>

          {/* Technique Code */}
          {techniqueCode && (
            <div className="bg-charcoal/5 rounded-lg p-4 font-mono text-sm text-charcoal/70">
              <code>{techniqueCode}</code>
            </div>
          )}

          {/* Truncation indicator */}
          <p className="text-sm text-stone italic">
            …plus plating logic, pairing, and memory device integration.
          </p>

          {/* Locked Full Recipe Section */}
          <div className="relative border border-stone/20 rounded-lg overflow-hidden">
            {/* Blurred preview content */}
            <div className="p-6 blur-sm pointer-events-none select-none">
              <h3 className="text-lg font-serif text-charcoal mb-3">Full Ingredients</h3>
              <div className="grid grid-cols-2 gap-2 text-sm text-charcoal/60">
                <span>• Premium ingredient 1</span>
                <span>• Seasonal element 2</span>
                <span>• Aromatic base 3</span>
                <span>• House-made component 4</span>
              </div>
            </div>
            
            {/* Lock overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-ivory via-ivory/90 to-transparent flex flex-col items-center justify-end pb-6">
              <Lock className="w-8 h-8 text-gold mb-3" />
              <p className="text-charcoal font-medium text-center px-4">
                Love what you see?
              </p>
              <p className="text-sm text-stone text-center px-4 mt-1 max-w-sm">
                Chef's Full Recipe includes ingredient specs, technique chains, plating logic, and export-ready PDFs.
              </p>
            </div>
          </div>

          {/* Waitlist signup */}
          <div className="bg-gold/5 border border-gold/20 rounded-lg p-5 space-y-4">
            {isUserSubscribed ? (
              renderSubscribedState()
            ) : (
              <>
                <div className="text-center">
                  <p className="text-sm text-charcoal font-medium mb-1">
                    🔹 Early Access: $5/month
                  </p>
                  <p className="text-xs text-stone">
                    🔹 First 100 free for life
                  </p>
                </div>

                {alreadySignedUp || submitted ? (
                  <div className="text-center py-2">
                    <CheckCircle className="w-10 h-10 text-green-500 mx-auto mb-2" />
                    <p className="text-charcoal font-medium text-sm">Confirmed!</p>
                    <p className="text-xs text-stone mt-1">
                      We've added <span className="font-medium text-charcoal">{submittedEmail || alreadySignedUp}</span> to the waitlist.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
                    <Input
                      type="email"
                      placeholder="your@email.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="flex-1 h-11 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                      disabled={loading}
                      autoComplete="email"
                    />
                    <Button 
                      type="submit" 
                      variant="hero"
                      className="h-11 px-6" 
                      disabled={loading}
                    >
                      {loading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <Lock className="w-4 h-4 mr-2" />
                          Reserve My Spot
                        </>
                      )}
                    </Button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-ivory border-t border-stone/10 px-6 py-4 flex gap-3">
          <Button variant="outline" onClick={onClose} className="flex-1 border-stone/20 hover:border-gold">
            Continue to Menu
          </Button>
        </div>
      </div>
    </div>
  );
}
