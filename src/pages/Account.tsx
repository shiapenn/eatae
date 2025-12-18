import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { ArrowLeft, Loader2, Save, Mail, User as UserIcon } from 'lucide-react';

interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  email: string;
}

export default function Account() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        navigate('/auth');
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        navigate('/auth');
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  useEffect(() => {
    if (user) {
      fetchProfile();
    }
  }, [user]);

  const fetchProfile = async () => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user?.id)
        .single();

      if (error) {
        // Profile might not exist yet, create it
        if (error.code === 'PGRST116') {
          const { data: newProfile, error: createError } = await supabase
            .from('profiles')
            .insert({
              user_id: user?.id,
              email: user?.email || '',
              display_name: user?.email?.split('@')[0] || ''
            })
            .select()
            .single();

          if (createError) throw createError;
          setProfile(newProfile);
          setDisplayName(newProfile?.display_name || '');
        } else {
          throw error;
        }
      } else {
        setProfile(data);
        setDisplayName(data?.display_name || '');
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
      toast.error('Failed to load profile');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!profile) return;
    
    if (displayName.length > 30) {
      toast.error('Display name must be 30 characters or less');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ display_name: displayName })
        .eq('user_id', user?.id);

      if (error) throw error;
      toast.success('Profile updated');
    } catch (error) {
      console.error('Error updating profile:', error);
      toast.error('Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    toast.success('Signed out successfully');
    navigate('/');
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-sm border-b border-stone/10">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <button 
            onClick={() => navigate('/')}
            className="text-xl font-serif text-charcoal hover:text-gold transition-colors"
          >
            WhatEat
          </button>
          <nav className="flex items-center gap-6">
            <button 
              onClick={() => navigate('/menu-library')}
              className="text-sm text-stone hover:text-charcoal transition-colors"
            >
              Menu
            </button>
            <button 
              onClick={() => navigate('/account')}
              className="text-sm text-gold font-medium"
            >
              Account
            </button>
          </nav>
        </div>
      </header>

      <div className="pt-24 pb-12 px-6">
        <div className="max-w-md mx-auto">
          {/* Back button */}
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-stone hover:text-charcoal transition-colors mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Back to WhatEat</span>
          </button>

          <h1 className="text-3xl font-serif text-charcoal mb-8">Account Settings</h1>

          <div className="space-y-6">
            {/* Display Name */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-charcoal">
                <UserIcon className="w-4 h-4 text-gold" />
                Display Name
              </Label>
              <Input
                type="text"
                placeholder="Your display name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={30}
                className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
              />
              <p className="text-xs text-stone">{displayName.length}/30 characters</p>
            </div>

            {/* Email (read-only) */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-charcoal">
                <Mail className="w-4 h-4 text-gold" />
                Email
              </Label>
              <Input
                type="email"
                value={profile?.email || user?.email || ''}
                disabled
                className="h-12 bg-stone/5 border-stone/20 text-stone cursor-not-allowed"
              />
              <p className="text-xs text-stone">Email cannot be changed</p>
            </div>

            {/* Save Button */}
            <Button
              variant="hero"
              size="lg"
              className="w-full"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : (
                <Save className="w-4 h-4 mr-2" />
              )}
              Save Changes
            </Button>

            {/* Sign Out */}
            <div className="pt-6 border-t border-stone/10">
              <Button
                variant="outline"
                size="lg"
                className="w-full text-stone hover:text-red-500 hover:border-red-500/30"
                onClick={handleSignOut}
              >
                Sign Out
              </Button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
