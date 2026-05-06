import { User as UserIcon } from "lucide-react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { SubscriptionTier } from "@/types/subscription";

interface TierAvatarRingProps {
  tier: SubscriptionTier;
  size: 32 | 48;
  avatarUrl: string | null;
  displayName: string;
  className?: string;
}

const tierRingClass: Record<SubscriptionTier, string> = {
  free: "ring-tier-free",
  home_chef: "ring-tier-home-chef",
  pro_host: "ring-tier-pro-host",
};

const sizeClass: Record<32 | 48, string> = {
  32: "h-8 w-8",
  48: "h-12 w-12",
};

export function TierAvatarRing({
  tier,
  size,
  avatarUrl,
  displayName,
  className,
}: TierAvatarRingProps) {
  const initials = displayName ? displayName.charAt(0).toUpperCase() : "";

  return (
    <Avatar
      className={cn(
        sizeClass[size],
        "ring-2 ring-offset-1 ring-offset-background",
        tierRingClass[tier],
        className
      )}
    >
      {avatarUrl ? <AvatarImage src={avatarUrl} alt={displayName || "Profile"} /> : null}
      <AvatarFallback className="bg-muted text-muted-foreground">
        {initials || <UserIcon className="w-4 h-4" />}
      </AvatarFallback>
    </Avatar>
  );
}
