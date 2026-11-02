import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { LogOut, Settings, CreditCard, MessageSquareHeart, ShoppingBag } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { FeedbackModal } from "@/components/FeedbackModal";
import { TierAvatarRing } from "@/components/TierAvatarRing";
import { useAvatar } from "@/hooks/useAvatar";
import { useQueryClient } from "@tanstack/react-query";
import { prefetchAccountPages } from "@/hooks/useAccountPageData";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface UserDropdownProps {
  user: User;
}

export function UserDropdown({ user }: UserDropdownProps) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { avatarUrl, displayName, tier } = useAvatar(user);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    client.clear();
    toast.success(t.messages.signedOut);
    navigate("/");
  };

  return (
    <DropdownMenu
      modal={false}
      onOpenChange={(open) => {
        if (open) prefetchAccountPages(client, user);
      }}
    >
      <DropdownMenuTrigger
        aria-label={t.userMenu.account}
        className="flex items-center gap-1.5 outline-none"
      >
        <TierAvatarRing tier={tier} size={32} avatarUrl={avatarUrl} displayName={displayName} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuItem onClick={() => navigate("/account/settings")} className="cursor-pointer">
          <Settings className="w-4 h-4 mr-2" />
          {t.userMenu.accountSettings}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => navigate("/account/purchased-menus")}
          className="cursor-pointer"
        >
          <ShoppingBag className="w-4 h-4 mr-2" />
          {t.userMenu.purchasedMenus}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate("/account/billing")} className="cursor-pointer">
          <CreditCard className="w-4 h-4 mr-2" />
          {t.userMenu.billing}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setFeedbackOpen(true)} className="cursor-pointer">
          <MessageSquareHeart className="w-4 h-4 mr-2" />
          {t.userMenu.giveFeedback}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleSignOut}
          className="cursor-pointer text-destructive focus:text-destructive"
        >
          <LogOut className="w-4 h-4 mr-2" />
          {t.userMenu.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
      <FeedbackModal open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </DropdownMenu>
  );
}
