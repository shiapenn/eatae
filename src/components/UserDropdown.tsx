import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { LogOut, ChevronDown, Settings, CreditCard, MessageSquareHeart } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { FeedbackModal } from '@/components/FeedbackModal';
import { TierAvatarRing } from '@/components/TierAvatarRing';
import { useAvatar } from '@/hooks/useAvatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface UserDropdownProps {
  user: User;
}

export function UserDropdown({ user }: UserDropdownProps) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { avatarUrl, displayName, tier } = useAvatar(user);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    toast.success(t.messages.signedOut);
    navigate('/');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-1.5 outline-none">
        <TierAvatarRing tier={tier} size={36} avatarUrl={avatarUrl} displayName={displayName} />
        <ChevronDown className="w-3 h-3 text-stone" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem 
          onClick={() => navigate('/account/settings')}
          className="cursor-pointer"
        >
          <Settings className="w-4 h-4 mr-2" />
          {t.userMenu.accountSettings}
        </DropdownMenuItem>
        <DropdownMenuItem 
          onClick={() => navigate('/account/billing')}
          className="cursor-pointer"
        >
          <CreditCard className="w-4 h-4 mr-2" />
          {t.userMenu.billing}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem 
          onClick={() => setFeedbackOpen(true)}
          className="cursor-pointer text-primary focus:text-primary"
        >
          <MessageSquareHeart className="w-4 h-4 mr-2" />
          {t.userMenu.giveFeedback}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem 
          onClick={handleSignOut}
          className="cursor-pointer text-red-500 focus:text-red-500"
        >
          <LogOut className="w-4 h-4 mr-2" />
          {t.userMenu.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
      <FeedbackModal open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </DropdownMenu>
  );
}
