// Optimized auth hook with waitlist status tracking

import { useState, useEffect } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

interface UseAuthReturn {
  user: User | null;
  session: Session | null;
  loading: boolean;
  waitlistStatus: string | null;
  waitlistIntent: string[] | null;
  refetchWaitlistStatus: () => Promise<void>;
}

export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [waitlistStatus, setWaitlistStatus] = useState<string | null>(null);
  const [waitlistIntent, setWaitlistIntent] = useState<string[] | null>(null);

  const fetchWaitlistStatus = async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('waitlist_status, waitlist_intent')
      .eq('user_id', userId)
      .single();

    if (!error && data) {
      setWaitlistStatus(data.waitlist_status);
      setWaitlistIntent(data.waitlist_intent);
    }
  };

  const refetchWaitlistStatus = async () => {
    if (user?.id) {
      await fetchWaitlistStatus(user.id);
    }
  };

  useEffect(() => {
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        setLoading(false);

        // Fetch waitlist status when user logs in
        if (session?.user?.id) {
          setTimeout(() => {
            fetchWaitlistStatus(session.user.id);
          }, 0);
        } else {
          setWaitlistStatus(null);
          setWaitlistIntent(null);
        }
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);

      if (session?.user?.id) {
        fetchWaitlistStatus(session.user.id);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  return { user, session, loading, waitlistStatus, waitlistIntent, refetchWaitlistStatus };
}
