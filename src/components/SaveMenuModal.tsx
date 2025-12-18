import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Mail, User as GoogleIcon } from 'lucide-react';
import { GeneratedMenu, MenuInput } from '@/types/menu';
import { User } from '@supabase/supabase-js';

interface SaveMenuModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menu: GeneratedMenu;
  input: MenuInput;
  user: User | null;
  onSaved: () => void;
}

export function SaveMenuModal({ open, onOpenChange, menu, input, user, onSaved }: SaveMenuModalProps) {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!user) return;
    
    setSaving(true);
    try {
      const { error } = await supabase
        .from('saved_menus')
        .insert({
          user_id: user.id,
          menu_name: menu.carteBlanche.phrase,
          carte_blanche_phrase: menu.carteBlanche.phrase,
          carte_blanche_symbol: menu.carteBlanche.symbol,
          dining_date: input.date,
          diners: input.persons,
          location: input.location,
          budget: input.budget,
          currency: input.currency,
          menu_data: menu as any,
          input_data: input as any,
        } as any);

      if (error) throw error;
      
      toast.success('Menu saved!');
      onSaved();
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving menu:', error);
      toast.error('Failed to save menu');
    } finally {
      setSaving(false);
    }
  };

  const handleGoogleAuth = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
        },
      });
      
      if (error) {
        toast.error(error.message);
      }
    } catch (error) {
      toast.error('Failed to connect with Google');
    } finally {
      setSaving(false);
    }
  };

  // If user is authenticated, save directly
  if (user) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl text-charcoal">Save Menu</DialogTitle>
            <DialogDescription className="text-stone">
              Save "{menu.carteBlanche.phrase}" to your menu library
            </DialogDescription>
          </DialogHeader>
          <div className="pt-4">
            <Button
              variant="hero"
              size="lg"
              className="w-full"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : null}
              Save Menu
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // For unauthenticated users, show auth options
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl text-charcoal">Save your menu for later</DialogTitle>
          <DialogDescription className="text-stone">
            Sign in to save "{menu.carteBlanche.phrase}" to your library
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 pt-4">
          <Button
            variant="outline"
            size="lg"
            className="w-full h-12 border-stone/20 hover:border-gold hover:bg-gold/5"
            onClick={handleGoogleAuth}
            disabled={saving}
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
          <Button
            variant="outline"
            size="lg"
            className="w-full h-12 border-stone/20 hover:border-gold hover:bg-gold/5"
            onClick={() => {
              onOpenChange(false);
              navigate('/auth');
            }}
          >
            <Mail className="w-5 h-5 mr-2" />
            Continue with Email
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
