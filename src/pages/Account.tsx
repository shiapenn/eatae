import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { ArrowLeft, Loader2, Save, Mail, User as UserIcon, Lock } from 'lucide-react';
import { UserDropdown } from '@/components/UserDropdown';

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
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        navigate('/');
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        navigate('/');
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
              display_name: user?.email?.split('@')[0] || '',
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

  const handleUpdatePassword = async () => {
    const p1 = newPassword;
    const p2 = confirmPassword;

    if (!p1 || !p2) {
      toast.error('Please enter and confirm your new password');
      return;
    }

    if (p1.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    if (p1 !== p2) {
      toast.error('Passwords do not match');
      return;
    }

    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: p1 });
      if (error) throw error;

      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password set. You can now sign in with email + password.');
    } catch (e) {
      console.error('Error updating password:', e);
      toast.error('Failed to set password');
    } finally {
      setUpdatingPassword(false);
    }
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
      <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-sm border-b border-stone/10">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <button
              onClick={() => navigate('/')}
              className="text-xl font-serif text-charcoal hover:text-gold transition-colors"
            >
              WhatEat
            </button>
            <button
              onClick={() => navigate('/menu-library')}
              className="text-sm text-stone hover:text-charcoal transition-colors"
            >
              Menu
            </button>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/', { state: { startInput: true } })}
              className="border-stone/20 hover:border-gold"
            >
              Create
            </Button>
            {user && <UserDropdown user={user} />}
          </div>
        </div>
      </header>

      <div className="pt-24 pb-12 px-6">
        <div className="max-w-md mx-auto">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-stone hover:text-charcoal transition-colors mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Back to WhatEat</span>
          </button>

          <h1 className="text-3xl font-serif text-charcoal mb-8">Personal Info</h1>

          <div className="space-y-6">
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

            <div className="space-y-3 rounded-lg border border-stone/10 bg-card p-4">
              <div>
                <h2 className="text-sm font-medium text-charcoal flex items-center gap-2">
                  <Lock className="w-4 h-4 text-gold" />
                  Set password
                </h2>
                <p className="text-xs text-stone mt-1">
                  If you previously used Google sign-in, setting a password lets you sign in with email + password too.
                </p>
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-stone">New password</Label>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-11 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                  placeholder="••••••••"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-stone">Confirm password</Label>
                <Input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-11 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                  placeholder="••••••••"
                />
              </div>

              <Button
                variant="outline"
                onClick={handleUpdatePassword}
                disabled={updatingPassword}
                className="border-stone/20 hover:border-gold"
              >
                {updatingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Set password'}
              </Button>
            </div>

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
          </div>
        </div>
      </div>
    </main>
  );
}
