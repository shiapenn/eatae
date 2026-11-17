// Delete Account Section Component
// Shows delete button with 3 states based on subscription status
// State A: Active subscription (disabled)
// State B: Canceled but in grace period (disabled)
// State C: Post-billing period or free tier (enabled)

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Loader2, Trash2 } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { DeleteFeedbackDialog } from "./DeleteFeedbackDialog";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AccountHeading } from "@/components/account/AccountLayout";
import { decideAccountDeletion, type DeletionDecision } from "@/lib/accountDeletionState";
import { fillCopy, formatDate } from "@/lib/localeFormat";

interface DeleteAccountSectionProps {
  userId: string;
  initialDecision?: DeletionDecision;
}

// setTimeout overflows above ~24.8 days; re-check at most this often.
const MAX_TIMER_MS = 2_147_000_000;

export function DeleteAccountSection({ userId, initialDecision }: DeleteAccountSectionProps) {
  const { t, language } = useLanguage();
  const [decision, setDecision] = useState<DeletionDecision>(
    initialDecision ?? {
      enabled: false,
      block: null,
      endsAt: null,
    }
  );
  const [loading, setLoading] = useState(!initialDecision);
  const [showFeedbackDialog, setShowFeedbackDialog] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [selectedFeedback, setSelectedFeedback] = useState<string[]>([]);
  const [otherFeedback, setOtherFeedback] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchDeletionState = useCallback(async () => {
    try {
      const { data: subscription, error } = await supabase
        .from("billing_subscriptions")
        .select("tier, status, cancel_at_period_end, current_period_end")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error && error.code !== "PGRST116") {
        console.error("Error fetching subscription:", error);
      }
      setDecision(decideAccountDeletion(subscription));
    } catch (error) {
      console.error("Error in fetchDeletionState:", error);
      setDecision({ enabled: true, block: null, endsAt: null });
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (initialDecision) {
      setDecision(initialDecision);
      setLoading(false);
    } else void fetchDeletionState();
  }, [
    fetchDeletionState,
    initialDecision?.enabled,
    initialDecision?.block,
    initialDecision?.endsAt,
  ]);

  // Unlock the button automatically once the paid period ends while the page stays open.
  useEffect(() => {
    if (decision.block !== "canceled" || !decision.endsAt) return;
    const wait = new Date(decision.endsAt).getTime() - Date.now();
    const timer = setTimeout(fetchDeletionState, Math.min(Math.max(wait, 0) + 1000, MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [decision, fetchDeletionState]);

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

  const template =
    decision.block === "active"
      ? t.deleteAccount?.stateActiveMessage
      : decision.block === "canceled"
        ? t.deleteAccount?.stateCanceledMessage
        : null;
  const displayMessage = template
    ? fillCopy(template, { endDate: formatDate(decision.endsAt, language, "long") ?? "" })
    : null;
  const deletionState = { enabled: decision.enabled };

  return (
    <>
      <div className="space-y-3 rounded-lg border border-stone/10 bg-card p-3 sm:p-4">
        <div>
          <AccountHeading size="sm" icon={Trash2}>
            {t.deleteAccount?.title || "Delete account"}
          </AccountHeading>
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
