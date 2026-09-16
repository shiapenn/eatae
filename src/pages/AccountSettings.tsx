// Account Settings Page
// Display Name, Email, and Password management

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, Save, Mail, User as UserIcon, Lock } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import { useAvatar } from "@/hooks/useAvatar";
import { LegalFooter } from "@/components/legal";
import { DeleteAccountSection } from "@/components/account";
import { ProfileAvatarUpload } from "@/components/account/ProfileAvatarUpload";
import { useLanguage } from "@/i18n/LanguageContext";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";

// Constants
const DISPLAY_NAME_MAX_LENGTH = 30;
const PASSWORD_MIN_LENGTH = 6;

interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  email: string;
}

export default function AccountSettings() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { avatarUrl, tier, refetch: refetchAvatar } = useAvatar(user);
  const { t } = useLanguage();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && user === null) {
      navigate("/", { replace: true });
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user) {
      fetchProfile();
    }
  }, [user]);

  const fetchProfile = async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", user.id)
        .single();

      if (error) {
        if (error.code === "PGRST116") {
          const { data: newProfile, error: createError } = await supabase
            .from("profiles")
            .insert({
              user_id: user.id,
              email: user.email || "",
              display_name: user.email?.split("@")[0] || "",
            } as never)
            .select()
            .single();

          if (createError) throw createError;
          setProfile(newProfile);
          setDisplayName(newProfile?.display_name || "");
        } else {
          throw error;
        }
      } else {
        setProfile(data);
        setDisplayName(data?.display_name || "");
      }
    } catch (error) {
      console.error("Error fetching profile:", error);
      toast.error("Failed to load profile");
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
        .from("profiles")
        .update({ display_name: displayName })
        .eq("user_id", user?.id ?? "");

      if (error) throw error;
      toast.success("Profile updated");
    } catch (error) {
      console.error("Error updating profile:", error);
      toast.error("Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!newPassword || !confirmPassword) {
      toast.error("Please enter and confirm your new password");
      return;
    }

    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      toast.error(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password set. You can now sign in with email + password.");
    } catch (e) {
      console.error("Error updating password:", e);
      toast.error("Failed to set password");
    } finally {
      setUpdatingPassword(false);
    }
  };

  // Auth is hydrated synchronously by useAuth; render the shell immediately
  // and show an inline spinner only while the profile is loading.
  return (
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
      <Seo meta={ROUTE_SEO.accountSettings} />
      <AppHeader
        user={user}
        onCreateNew={() => navigate("/", { state: { startInput: true } })}
        showCreateButton={true}
        showAuthButtons={false}
      />

      <div className="flex-1 pt-20 sm:pt-24 pb-8 sm:pb-12 px-4 sm:px-6">
        <div className="max-w-lg mx-auto">
          <h1 className="text-2xl sm:text-3xl font-serif text-charcoal mb-6 sm:mb-8">
            {t.userMenu?.accountSettings || "Account Settings"}
          </h1>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-gold" />
            </div>
          ) : (
            <div className="space-y-6">
              {/* Profile Picture Section */}
              {user && (
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-charcoal text-sm">
                    {t.account?.profilePicture || "Profile Picture"}
                  </Label>
                  <ProfileAvatarUpload
                    userId={user.id}
                    avatarUrl={avatarUrl}
                    tier={tier}
                    onAvatarUpdated={() => refetchAvatar()}
                  />
                </div>
              )}

              {/* Profile Section */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-charcoal text-sm">
                    <UserIcon className="w-4 h-4 text-gold" />
                    {t.account?.displayName || "Display Name"}
                  </Label>
                  <Input
                    type="text"
                    placeholder={t.account?.displayNamePlaceholder || "Your display name"}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={DISPLAY_NAME_MAX_LENGTH}
                    className="h-11 sm:h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                  />
                  <p className="text-xs text-stone">
                    {displayName.length}/{DISPLAY_NAME_MAX_LENGTH}{" "}
                    {t.account?.characters || "characters"}
                  </p>
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-charcoal text-sm">
                    <Mail className="w-4 h-4 text-gold" />
                    {t.account?.email || "Email"}
                  </Label>
                  <Input
                    type="email"
                    value={profile?.email || user?.email || ""}
                    disabled
                    className="h-11 sm:h-12 bg-muted border-stone/20 text-muted-foreground cursor-not-allowed"
                  />
                  <p className="text-xs text-stone">
                    {t.account?.emailCantChange || "Email cannot be changed"}
                  </p>
                </div>

                <div className="space-y-3 rounded-lg border border-stone/10 bg-card p-3 sm:p-4">
                  <div>
                    <h2 className="text-sm font-medium text-charcoal flex items-center gap-2">
                      <Lock className="w-4 h-4 text-gold" />
                      {t.account?.setPassword || "Set password"}
                    </h2>
                    <p className="text-xs text-stone mt-1">
                      {t.account?.setPasswordHint ||
                        "If you previously used Google sign-in, setting a password lets you sign in with email + password too."}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs text-stone">
                      {t.account?.newPassword || "New password"}
                    </Label>
                    <Input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="h-10 sm:h-11 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                      placeholder={"\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022"}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs text-stone">
                      {t.account?.confirmPassword || "Confirm password"}
                    </Label>
                    <Input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="h-10 sm:h-11 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                      placeholder={"\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022"}
                    />
                  </div>

                  <Button
                    variant="outline"
                    onClick={handleUpdatePassword}
                    disabled={updatingPassword}
                    className="border-stone/20 hover:border-gold text-sm h-9 sm:h-10"
                  >
                    {updatingPassword ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      t.account?.setPasswordBtn || "Set password"
                    )}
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
                  {t.account?.saveChanges || "Save Changes"}
                </Button>

                {/* Delete Account Section */}
                {user && <DeleteAccountSection userId={user.id} />}
              </div>
            </div>
          )}
        </div>
      </div>

      <LegalFooter />
    </main>
  );
}
