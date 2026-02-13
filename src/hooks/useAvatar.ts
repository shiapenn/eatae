import { useState, useEffect, useCallback } from 'react';
import { User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { SubscriptionTier } from '@/types/subscription';

interface UseAvatarReturn {
  avatarUrl: string | null;
  displayName: string;
  tier: SubscriptionTier;
  loading: boolean;
  refetch: () => Promise<void>;
}

export function useAvatar(user: User | null): UseAvatarReturn {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [tier, setTier] = useState<SubscriptionTier>('free');
  const [loading, setLoading] = useState(true);

  const fetch = useCallback(async () => {
    if (!user) {
      setAvatarUrl(null);
      setDisplayName('');
      setTier('free');
      setLoading(false);
      return;
    }

    try {
      const [profileRes, subRes] = await Promise.all([
        supabase.from('profiles').select('avatar_url, display_name').eq('user_id', user.id).single(),
        supabase.from('subscriptions').select('tier').eq('user_id', user.id).maybeSingle(),
      ]);

      const profile = profileRes.data;
      setDisplayName(profile?.display_name || user.email?.split('@')[0] || 'User');

      // Priority: uploaded avatar > Google avatar from profile > Google avatar from metadata
      const googleAvatar = user.user_metadata?.avatar_url || user.user_metadata?.picture;
      setAvatarUrl(profile?.avatar_url || googleAvatar || null);

      setTier((subRes.data?.tier as SubscriptionTier) || 'free');
    } catch {
      setDisplayName(user.email?.split('@')[0] || 'User');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetch();
  }, [fetch]);

  return { avatarUrl, displayName, tier, loading, refetch: fetch };
}
