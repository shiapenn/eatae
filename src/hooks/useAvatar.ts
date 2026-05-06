import { useState, useEffect, useCallback } from "react";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { SubscriptionTier } from "@/types/subscription";

interface UseAvatarReturn {
  avatarUrl: string | null;
  displayName: string;
  tier: SubscriptionTier;
  loading: boolean;
  refetch: () => Promise<void>;
}

// Module-level cache to persist avatar data across component mounts/navigations
const avatarCache = new Map<
  string,
  { avatarUrl: string | null; displayName: string; tier: SubscriptionTier }
>();

export function useAvatar(user: User | null): UseAvatarReturn {
  const cached = user ? avatarCache.get(user.id) : undefined;

  const [avatarUrl, setAvatarUrl] = useState<string | null>(cached?.avatarUrl ?? null);
  const [displayName, setDisplayName] = useState(cached?.displayName ?? "");
  const [tier, setTier] = useState<SubscriptionTier>(cached?.tier ?? "free");
  const [loading, setLoading] = useState(!cached);

  const fetchData = useCallback(async () => {
    if (!user) {
      setAvatarUrl(null);
      setDisplayName("");
      setTier("free");
      setLoading(false);
      return;
    }

    try {
      const [profileRes, subRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("avatar_url, display_name")
          .eq("user_id", user.id)
          .single(),
        supabase.from("subscriptions").select("tier").eq("user_id", user.id).maybeSingle(),
      ]);

      const profile = profileRes.data;
      const name = profile?.display_name || user.email?.split("@")[0] || "User";
      const googleAvatar = user.user_metadata?.avatar_url || user.user_metadata?.picture;
      const url = profile?.avatar_url || googleAvatar || null;
      const t = (subRes.data?.tier as SubscriptionTier) || "free";

      avatarCache.set(user.id, { avatarUrl: url, displayName: name, tier: t });

      setDisplayName(name);
      setAvatarUrl(url);
      setTier(t);
    } catch {
      setDisplayName(user.email?.split("@")[0] || "User");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { avatarUrl, displayName, tier, loading, refetch: fetchData };
}
