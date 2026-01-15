// Account Page with Subscription Management
// Optimized from Version 1: Added subscription & usage display

import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { ArrowLeft, Loader2, Save, Mail, User as UserIcon, Lock, CreditCard, TrendingUp, AlertCircle } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { LegalFooter } from '@/components/legal';
import { UsageDisplay, TotalLimitsDisplay, CancellationModal, PostDowngradeNotice } from '@/components/pricing';
import { getTierConfig } from '@/types/subscription';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

// Constants
const DISPLAY_NAME_MAX_LENGTH = 30;
const PASSWORD_MIN_LENGTH = 6;

interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  email: string;
}

export default function Account() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { subscription, usage, limits, loading: subLoading, refreshUsage } = useSubscription(user);
  
  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/');
    }
  }, [user, authLoading, navigate]);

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

    if (displayName.length > DISPLAY_NAME_MAX_LENGTH) {
      toast.error(`Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or less`);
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
    if (!newPassword || !confirmPassword) {
      toast.error('Please enter and confirm your new password');
      return;
    }

    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      toast.error(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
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

  const handleCancelSubscription = async () => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      
      if (!accessToken) {
        throw new Error('Not authenticated');
      }

      const { data, error } = await supabase.functions.invoke('cancel-subscription', {
        body: { action: 'cancel', reason: 'user_requested' },
      });

      if (error) throw error;

      if (data?.success) {
        if (data.refundProcessed) {
          toast.success(`Subscription cancelled. Refund of $${data.refundAmount?.toFixed(2)} processed.`);
        } else {
          toast.success(`Subscription will end on ${data.formattedEndDate}`);
        }
        setShowCancelModal(false);
        
        // Refresh subscription and usage data without full page reload
        // First call check-subscription to sync from Stripe
        await supabase.functions.invoke('check-subscription');
        // Then refresh local state
        await refreshUsage();
      } else {
        throw new Error(data?.error || 'Cancellation failed');
      }
    } catch (error) {
      console.error('Cancellation error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to cancel subscription');
    }
  };

  const tierConfig = subscription ? getTierConfig(subscription.tier) : null;
  const isPaidTier = subscription && subscription.tier !== 'free';

  // Trigger #13: Account Dashboard Usage - Check if approaching limits (80%+)
  const usageWarning = useMemo(() => {
    if (!usage || !limits) return null;
    
    const warnings: string[] = [];
    const tier = subscription?.tier || 'free';
    
    // Weekly menus at 80%+
    if (limits.weeklyMenuLimit !== -1) {
      const menuPercent = (usage.weeklyMenus / limits.weeklyMenuLimit) * 100;
      if (menuPercent >= 80 && menuPercent < 100) {
        warnings.push(`menu generations (${Math.round(menuPercent)}%)`);
      }
    }
    
    // Weekly PDFs at 80%+
    if (limits.weeklyPdfLimit !== -1) {
      const pdfPercent = (usage.weeklyPdfs / limits.weeklyPdfLimit) * 100;
      if (pdfPercent >= 80 && pdfPercent < 100) {
        warnings.push(`PDF exports (${Math.round(pdfPercent)}%)`);
      }
    }
    
    // Saved menus at 80%+
    if (limits.savedMenuLimit !== -1) {
      const savedPercent = (usage.totalSavedMenus / limits.savedMenuLimit) * 100;
      if (savedPercent >= 80 && savedPercent < 100) {
        warnings.push(`saved menus (${Math.round(savedPercent)}%)`);
      }
    }
    
    if (warnings.length === 0) return null;
    
    return {
      tier,
      items: warnings,
      message: `You're approaching your ${tier === 'free' ? 'free tier' : 'plan'} limit for ${warnings.join(' and ')}.`,
      upgradeTo: tier === 'free' ? 'Home Chef' : tier === 'home_chef' ? 'Pro Host' : null,
    };
  }, [usage, limits, subscription?.tier]);

  if (authLoading || loading) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppHeader
        user={user}
        onCreateNew={() => navigate('/', { state: { startInput: true } })}
        showCreateButton={true}
        showAuthButtons={false}
      />

      <div className="flex-1 pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-lg mx-auto">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-stone hover:text-charcoal transition-colors mb-6 sm:mb-8"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Back to WhatEat</span>
          </button>

          <h1 className="text-2xl sm:text-3xl font-serif text-charcoal mb-6 sm:mb-8">Account</h1>

          <div className="space-y-6">
            {/* Subscription Section */}
            <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-gold" />
                  <h2 className="text-lg font-medium text-charcoal">Subscription</h2>
                </div>
                {tierConfig?.popular && (
                  <span className="text-xs bg-gold/10 text-gold px-2 py-1 rounded-full">
                    Most Popular
                  </span>
                )}
              </div>

              {subLoading ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="w-5 h-5 animate-spin text-gold" />
                </div>
              ) : (
                <>
                  <div className="flex items-baseline justify-between">
                    <div>
                      <p className="text-xl font-serif text-charcoal">
                        {tierConfig?.name || 'Free'}
                      </p>
                      {subscription?.billingCycle && (
                        <p className="text-sm text-stone">
                          {subscription.billingCycle === 'annual' ? 'Annual' : 'Monthly'} billing
                        </p>
                      )}
                    </div>
                    {isPaidTier && subscription.currentPeriodEnd && (
                      <p className="text-sm text-stone">
                        Renews {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => navigate('/pricing')}
                    >
                      <TrendingUp className="w-4 h-4 mr-1" />
                      {isPaidTier ? 'Change Plan' : 'Upgrade'}
                    </Button>
                    {isPaidTier && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setShowCancelModal(true)}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Post-Downgrade Notice - shows when over limits */}
            {usage && limits && subscription && (
              <PostDowngradeNotice
                tier={subscription.tier}
                usage={usage}
                limits={limits}
              />
            )}

            {/* Usage Warning Banner - Trigger #13 */}
            {usageWarning && usageWarning.upgradeTo && (
              <Alert className="border-gold/30 bg-gold/5">
                <AlertCircle className="h-4 w-4 text-gold" />
                <AlertTitle className="text-charcoal">Approaching Limits</AlertTitle>
                <AlertDescription className="text-stone">
                  {usageWarning.message}
                  <Button
                    variant="link"
                    className="h-auto p-0 ml-1 text-gold hover:text-gold/80"
                    onClick={() => navigate('/pricing')}
                  >
                    Upgrade to {usageWarning.upgradeTo} for more →
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* Weekly Usage Section */}
            {usage && limits && (
              <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
                <h2 className="text-lg font-medium text-charcoal">Usage This Week</h2>
                <UsageDisplay usage={usage} limits={limits} showWeeklyOnly={true} />
                <p className="text-xs text-stone">
                  Resets every Monday at 12am UTC
                </p>
              </div>
            )}

            {/* Total Limits Section - Saved menus is a hard limit, not weekly */}
            {usage && limits && (
              <div className="rounded-lg border border-stone/10 bg-card p-4 sm:p-6 space-y-4">
                <h2 className="text-lg font-medium text-charcoal">Storage Limits</h2>
                <TotalLimitsDisplay usage={usage} limits={limits} />
                <p className="text-xs text-stone">
                  Total saved menus across your account (does not reset)
                </p>
              </div>
            )}

            {/* Profile Section */}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-charcoal text-sm">
                  <UserIcon className="w-4 h-4 text-gold" />
                  Display Name
                </Label>
                <Input
                  type="text"
                  placeholder="Your display name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  className="h-11 sm:h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                />
                <p className="text-xs text-stone">{displayName.length}/{DISPLAY_NAME_MAX_LENGTH} characters</p>
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-charcoal text-sm">
                  <Mail className="w-4 h-4 text-gold" />
                  Email
                </Label>
                <Input
                  type="email"
                  value={profile?.email || user?.email || ''}
                  disabled
                  className="h-11 sm:h-12 bg-stone/5 border-stone/20 text-stone cursor-not-allowed"
                />
                <p className="text-xs text-stone">Email cannot be changed</p>
              </div>

              <div className="space-y-3 rounded-lg border border-stone/10 bg-card p-3 sm:p-4">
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
                    className="h-10 sm:h-11 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                    placeholder={'\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022'}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs text-stone">Confirm password</Label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-10 sm:h-11 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                    placeholder={'\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022'}
                  />
                </div>

                <Button
                  variant="outline"
                  onClick={handleUpdatePassword}
                  disabled={updatingPassword}
                  className="border-stone/20 hover:border-gold text-sm h-9 sm:h-10"
                >
                  {updatingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Set password'}
                </Button>
              </div>

              <Button
                variant="hero"
                size="lg"
                className="w-full h-11 sm:h-12"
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
      </div>

      <LegalFooter />

      {/* Cancellation Modal */}
      {subscription && isPaidTier && (
        <CancellationModal
          open={showCancelModal}
          onOpenChange={setShowCancelModal}
          subscription={subscription}
          pdfExportsUsed={usage?.weeklyPdfs || 0}
          onConfirmCancel={handleCancelSubscription}
        />
      )}
    </main>
  );
}
