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
import { AccountLayout, AccountHeading } from "@/components/account/AccountLayout";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useAccountProfile } from "@/hooks/useAccountPageData";
import { usePageDataGate } from "@/hooks/usePageDataGate";
import { PageDataBoundary, PageCardError } from "@/components/PageDataBoundary";
import { decideAccountDeletion } from "@/lib/accountDeletionState";
import { DeleteAccountSection } from "@/components/account";
import { ProfileAvatarUpload } from "@/components/account/ProfileAvatarUpload";
import { useLanguage } from "@/i18n/LanguageContext";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";

// Constants
const DISPLAY_NAME_MAX_LENGTH = 30;
const PASSWORD_MIN_LENGTH = 6;

export default function AccountSettings() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const profileQuery = useAccountProfile(user?.id);
  const {
    subscription,
    loading: subscriptionLoading,
    error: subscriptionError,
    refreshUsage,
  } = useSubscription(user);
  const profile = profileQuery.data;
  const avatarUrl =
    profile?.avatar_url || user?.user_metadata?.avatar_url || user?.user_metadata?.picture || null;
  const tier = subscription?.tier ?? "free";
  const gate = usePageDataGate(
    `settings:${user?.id}`,
    [
      {
        id: "profile",
        pending: profileQuery.isPending || profileQuery.isFetching,
        error: profileQuery.isError,
      },
      { id: "deletion", pending: subscriptionLoading, error: Boolean(subscriptionError) },
    ],
    authLoading
  );
  const retryPage = () => {
    const failed = gate.failedIds;
    gate.retry();
    void Promise.all([
      failed.includes("profile") && profileQuery.refetch(),
      failed.includes("deletion") && refreshUsage(),
    ]);
  };
  const deletionDecision = decideAccountDeletion(
    subscription
      ? {
          tier: subscription.tier,
          status: subscription.status,
          cancel_at_period_end: subscription.cancelAtPeriodEnd,
          current_period_end: subscription.currentPeriodEnd,
        }
      : null
  );
  const { t } = useLanguage();

  const [displayName, setDisplayName] = useState("");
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
    setDisplayName(profile?.display_name ?? "");
  }, [profile?.display_name]);

  const handleSave = async () => {
    if (!profile) return;

    if (displayName.length > DISPLAY_NAME_MAX_LENGTH) {
      toast.error(t.messages.displayNameTooLong);
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ display_name: displayName })
        .eq("user_id", user?.id ?? "");

      if (error) throw error;
      toast.success(t.messages.profileUpdated);
    } catch (error) {
      console.error("Error updating profile:", error);
      toast.error(t.messages.failedToUpdateProfile);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!newPassword || !confirmPassword) {
      toast.error(t.messages.passwordConfirmationRequired);
      return;
    }

    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      toast.error(t.messages.passwordTooShort);
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error(t.messages.passwordsDoNotMatch);
      return;
    }

    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      setNewPassword("");
      setConfirmPassword("");
      toast.success(t.messages.passwordSet);
    } catch (e) {
      console.error("Error updating password:", e);
      toast.error(t.messages.failedToSetPassword);
    } finally {
      setUpdatingPassword(false);
    }
  };

  // Auth is hydrated synchronously by useAuth; render the shell immediately
  // and show an inline spinner only while the profile is loading.
  return (
    <AccountLayout user={user} title={t.userMenu.accountSettings}>
      <Seo meta={ROUTE_SEO.accountSettings} />

      <PageDataBoundary
        pending={gate.pending}
        layout="settings"
        failed={gate.sharedFailure}
        onRetry={retryPage}
      >
        <div className="space-y-6" data-testid="settings-cards">
          {gate.unavailable("profile") ? (
            <PageCardError title={t.userMenu.accountSettings} icon={UserIcon} onRetry={retryPage} />
          ) : (
            <>
              {/* Profile Picture Section */}
              {user && (
                <div className="space-y-2">
                  <Label
                    htmlFor="account-display-name"
                    className="flex items-center gap-2 text-charcoal text-sm"
                  >
                    {t.account?.profilePicture || "Profile Picture"}
                  </Label>
                  <ProfileAvatarUpload
                    userId={user.id}
                    avatarUrl={avatarUrl}
                    tier={tier}
                    onAvatarUpdated={() => void profileQuery.refetch()}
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
                    id="account-display-name"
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
                  <Label
                    htmlFor="account-email"
                    className="flex items-center gap-2 text-charcoal text-sm"
                  >
                    <Mail className="w-4 h-4 text-gold" />
                    {t.account?.email || "Email"}
                  </Label>
                  <Input
                    id="account-email"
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
                    <AccountHeading size="sm" icon={Lock}>
                      {t.account?.setPassword || "Set password"}
                    </AccountHeading>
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
              </div>
            </>
          )}
          <div data-card="deletion">
            {gate.unavailable("deletion") ? (
              <PageCardError title={t.deleteAccount.title} onRetry={retryPage} />
            ) : (
              user && <DeleteAccountSection userId={user.id} initialDecision={deletionDecision} />
            )}
          </div>
        </div>
      </PageDataBoundary>
    </AccountLayout>
  );
}
