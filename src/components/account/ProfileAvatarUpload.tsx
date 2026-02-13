import { useState, useRef } from 'react';
import { Camera, User as UserIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useLanguage } from '@/i18n/LanguageContext';
import { AvatarCropDialog } from './AvatarCropDialog';
import { TierAvatarRing } from '@/components/TierAvatarRing';
import { SubscriptionTier } from '@/types/subscription';

interface ProfileAvatarUploadProps {
  userId: string;
  avatarUrl: string | null;
  tier: SubscriptionTier;
  onAvatarUpdated: (url: string) => void;
}

export function ProfileAvatarUpload({ userId, avatarUrl, tier, onAvatarUpdated }: ProfileAvatarUploadProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => setCropSrc(reader.result as string);
    reader.readAsDataURL(file);

    // Reset so same file can be selected again
    e.target.value = '';
  };

  const handleCropConfirm = async (blob: Blob) => {
    try {
      const fileName = `${userId}/avatar.webp`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, blob, { upsert: true, contentType: 'image/webp' });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(fileName);
      const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;

      const { error: profileError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('user_id', userId);

      if (profileError) throw profileError;

      onAvatarUpdated(publicUrl);
      toast.success(t.account?.pictureUpdated || 'Profile picture updated');
    } catch (err) {
      console.error('Avatar upload error:', err);
      toast.error(t.account?.uploadFailed || 'Failed to upload profile picture');
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
        <TierAvatarRing tier={tier} size={48} avatarUrl={avatarUrl} displayName="" />
        <div className="absolute inset-0 flex items-center justify-center rounded-full bg-charcoal/0 group-hover:bg-charcoal/40 transition-colors">
          <Camera className="w-5 h-5 text-primary-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </div>
      <button
        onClick={() => fileInputRef.current?.click()}
        className="text-xs text-primary hover:text-primary/80 transition-colors"
      >
        {t.account?.changePhoto || 'Change photo'}
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileSelect}
      />
      {cropSrc && (
        <AvatarCropDialog
          open={!!cropSrc}
          onOpenChange={(open) => !open && setCropSrc(null)}
          imageSrc={cropSrc}
          onConfirm={handleCropConfirm}
        />
      )}
    </div>
  );
}
