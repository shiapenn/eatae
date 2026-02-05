import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { User as UserIcon, LogOut, ChevronDown, Settings, CreditCard, MessageSquareHeart } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { FeedbackModal } from '@/components/FeedbackModal';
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
  const [displayName, setDisplayName] = useState<string>('');
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  useEffect(() => {
    fetchDisplayName();
  }, [user]);

  const fetchDisplayName = async () => {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('user_id', user.id)
        .single();

      if (data?.display_name) {
        setDisplayName(data.display_name);
      } else {
        setDisplayName(user.email?.split('@')[0] || 'User');
      }
    } catch (error) {
      setDisplayName(user.email?.split('@')[0] || 'User');
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    toast.success(t.messages.signedOut);
    navigate('/');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 text-sm text-stone hover:text-charcoal transition-colors outline-none">
        <UserIcon className="w-4 h-4" />
        <span className="hidden sm:inline max-w-[100px] truncate">{displayName}</span>
        <ChevronDown className="w-3 h-3" />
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
