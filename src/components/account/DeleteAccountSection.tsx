// Delete Account Section Component
// Shows delete button with 3 states based on subscription status
// State A: Active subscription (disabled)
// State B: Canceled but in grace period (disabled)
// State C: Post-billing period or free tier (enabled)

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Loader2, Trash2 } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { DeleteFeedbackDialog } from "./DeleteFeedbackDialog";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface DeleteAccountSectionProps {
  userId: string;
}

interface DeletionState {
  enabled: boolean;
  message: string | null;
  endDate: string | null;
}

export function DeleteAccountSection({ userId }: DeleteAccountSectionProps) {
  const { t } = useLanguage();
  const [deletionState, setDeletionState] = useState<DeletionState>({
    enabled: false,
    message: null,
    endDate: null,
  });
  const [loading, setLoading] = useState(true);
  const [showFeedbackDialog, setShowFeedbackDialog] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [selectedFeedback, setSelectedFeedback] = useState<string[]>([]);
  const [otherFeedback, setOtherFeedback] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    fetchDeletionState();
  }, [userId]);

  const fetchDeletionState = async () => {
    try {
      // Fetch subscription data
      const { data: subscription, error } = await supabase
        .from("subscriptions")
        .select("tier, status, cancel_at_period_end, current_period_end")
        .eq("user_id", userId)
        .single();

      if (error && error.code !== "PGRST116") {
        console.error("Error fetching subscription:", error);
      }

      // Determine deletion state
      const state = calculateDeletionState(subscription);
      setDeletionState(state);
    } catch (error) {
      console.error("Error in fetchDeletionState:", error);
      // Default to enabled for free users if error
      setDeletionState({ enabled: true, message: null, endDate: null });
    } finally {
      setLoading(false);
    }
  };

  const calculateDeletionState = (
    subscription: {
      tier?: string;
      status?: string;
      cancel_at_period_end?: boolean | null;
      current_period_end?: string | null;
    } | null
  ): DeletionState => {
    // No subscription or free tier = can delete
    if (!subscription || subscription.tier === "free") {
      return { enabled: true, message: null, endDate: null };
    }

    const now = new Date();
    const endDate = subscription.current_period_end
      ? new Date(subscription.current_period_end)
      : null;

    const formattedEndDate = endDate
      ? endDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
      : null;

    // State A: Active subscription (not canceled)
    if (subscription.status === "active" && !subscription.cancel_at_period_end) {
      return {
        enabled: false,
        message:
          t.deleteAccount?.stateActiveMessage ||
          `You can cancel your subscription now. Your account will remain active until ${formattedEndDate}. You may delete your account after that date.`,
        endDate: formattedEndDate,
      };
    }

    // State B: Canceled but still in billing period
    if (subscription.cancel_at_period_end && endDate && now < endDate) {
      return {
        enabled: false,
        message:
          t.deleteAccount?.stateCanceledMessage ||
          `You've canceled your subscription. Your account will remain active until ${formattedEndDate}. You may delete your account after that date.`,
        endDate: formattedEndDate,
      };
    }

    // State C: Post-billing period (can delete)
    return { enabled: true, message: null, endDate: null };
  };

  const handleDeleteClick = () => {
    setShowFeedbackDialog(true);
  };

  const handleFeedbackContinue = () => {
    setShowFeedbackDialog(false);
    setShowConfirmDialog(true);
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;

      if (!accessToken) {
        throw new Error("Not authenticated");
      }

      // Call delete account edge function
      const response = await supabase.functions.invoke("delete-account", {
        body: {
          feedback: selectedFeedback,
          otherFeedback: otherFeedback.trim() || null,
        },
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (response.error) {
        const detail = await response.error.context?.json?.().catch(() => null);
        if (detail?.code === "menu_deletion_failed") {
          toast.error(t.deleteAccount.menuDeletionFailed);
          setIsDeleting(false);
          setShowConfirmDialog(false);
          return;
        }
        throw new Error(response.error.message || "Failed to delete account");
      }

      // Sign out and redirect
      await supabase.auth.signOut();

      // Show success message and redirect
      window.location.href = "/?deleted=true";
    } catch (error) {
      console.error("Error deleting account:", error);
      toast.error(t.deleteAccount.deletionFailed);
      setIsDeleting(false);
      setShowConfirmDialog(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-4">
        <Loader2 className="w-5 h-5 animate-spin text-stone" />
      </div>
    );
  }

  // Format message with actual end date
  const displayMessage = deletionState.message?.replace(
    /\$\{formattedEndDate\}/g,
    deletionState.endDate || ""
  );

  return (
    <>
      <div className="space-y-3 rounded-lg border border-stone/10 bg-card p-3 sm:p-4">
        <div>
          <h2 className="text-sm font-medium text-charcoal flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-gold" />
            {t.deleteAccount?.title || "Delete Account"}
          </h2>
          <p className="text-xs text-stone mt-1">
            {deletionState.enabled
              ? t.deleteAccount?.descriptionEnabled ||
                "Permanently remove all your data from Eatae."
              : displayMessage}
          </p>
        </div>

        {!deletionState.enabled && displayMessage ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="inline-block">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleDeleteClick}
                  disabled
                  className="text-sm h-9 sm:h-10 pointer-events-none"
                >
                  {t.deleteAccount?.button || "Delete your account"}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">{displayMessage}</TooltipContent>
          </Tooltip>
        ) : (
          <Button
            variant="destructive"
            size="sm"
            onClick={handleDeleteClick}
            disabled={!deletionState.enabled}
            className="text-sm h-9 sm:h-10"
          >
            {t.deleteAccount?.button || "Delete your account"}
          </Button>
        )}
      </div>

      <DeleteFeedbackDialog
        open={showFeedbackDialog}
        onOpenChange={setShowFeedbackDialog}
        selectedFeedback={selectedFeedback}
        onSelectedFeedbackChange={setSelectedFeedback}
        otherFeedback={otherFeedback}
        onOtherFeedbackChange={setOtherFeedback}
        onContinue={handleFeedbackContinue}
      />

      <DeleteConfirmDialog
        open={showConfirmDialog}
        onOpenChange={setShowConfirmDialog}
        onConfirm={handleConfirmDelete}
        isDeleting={isDeleting}
      />
    </>
  );
}
