/** ## Modification Guide: avatar/profile/tier share the owner-scoped account display cache. */
import { useCallback } from "react";
import { User } from "@supabase/supabase-js";
import { SubscriptionTier } from "@/types/subscription";
import { useAccountProfile } from "@/hooks/useAccountPageData";
import { useSubscription } from "@/hooks/useSubscription";
interface UseAvatarReturn {
  avatarUrl: string | null;
  displayName: string;
  tier: SubscriptionTier;
  loading: boolean;
  refetch: () => Promise<void>;
}
export function useAvatar(user: User | null): UseAvatarReturn {
  const profile = useAccountProfile(user?.id);
  const { subscription, loading, refreshUsage } = useSubscription(user);
  const refetch = useCallback(async () => {
    await Promise.all([profile.refetch(), refreshUsage()]);
  }, [profile.refetch, refreshUsage]);
  return {
    avatarUrl:
      profile.data?.avatar_url ||
      user?.user_metadata?.avatar_url ||
      user?.user_metadata?.picture ||
      null,
    displayName: profile.data?.display_name || user?.email?.split("@")[0] || "",
    tier: subscription?.tier ?? "free",
    loading: Boolean(user) && (profile.isPending || loading),
    refetch,
  };
}
