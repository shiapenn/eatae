/**
 * ## Modification Guide
 * 1. Design Tweak: Update styles via Tailwind classes, colors from design tokens
 * 2. Logic Swap: Modify the feedback submission logic in useMenuFeedback hook
 * 3. Data Source: Supabase menu_feedback table with upsert on (menu_id, user_id)
 * 4. i18n: All strings from src/i18n/locales/{en,zh}.json under "menuFeedback" key
 */

import { useState, useEffect } from "react";
import { ThumbsUp, ThumbsDown, X } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";

type FeedbackRating = "up" | "down" | null;
type FeedbackReason =
  | "ingredient_authenticity"
  | "technique_justification"
  | "budget_alignment"
  | "cultural_sensitivity"
  | "narrative_cohesion"
  | "other";

/**
 * Hook to manage menu feedback state with Supabase persistence
 */
export function useMenuFeedback(menuId: string) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [rating, setRating] = useState<FeedbackRating>(null);
  const [showFeedbackModule, setShowFeedbackModule] = useState(false);

  const [selectedReason, setSelectedReason] = useState<FeedbackReason | null>(null);
  const [otherText, setOtherText] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  // Load existing feedback from Supabase on mount
  useEffect(() => {
    async function loadFeedback() {
      if (!user || !menuId) {
        setIsLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from("menu_feedback")
          .select("rating, reason, other_text")
          .eq("menu_id", menuId)
          .eq("user_id", user.id)
          .maybeSingle();

        if (error) {
          console.error("Failed to load feedback:", error);
        } else if (data) {
          setRating(data.rating as FeedbackRating);
          if (data.reason) setSelectedReason(data.reason as FeedbackReason);
          if (data.other_text) setOtherText(data.other_text);
        }
      } catch (e) {
        console.error("Error loading feedback:", e);
      } finally {
        setIsLoading(false);
      }
    }

    loadFeedback();
  }, [menuId, user]);

  // Persist feedback to backend
  const persistFeedback = async (
    newRating: FeedbackRating,
    reason?: FeedbackReason | null,
    text?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!user || !menuId) {
      return { ok: false, error: "missing_context" };
    }

    try {
      if (newRating === null) {
        // Delete feedback if rating is cleared
        const { error } = await supabase
          .from("menu_feedback")
          .delete()
          .eq("menu_id", menuId)
          .eq("user_id", user.id);

        if (error) throw error;
      } else {
        // Upsert feedback
        const { error } = await supabase.from("menu_feedback").upsert(
          {
            menu_id: menuId,
            user_id: user.id,
            rating: newRating,
            reason: reason || null,
            other_text: reason === "other" ? text || null : null,
          },
          {
            onConflict: "menu_id,user_id",
          }
        );

        if (error) throw error;
      }

      return { ok: true };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("Error persisting menu feedback:", e);
      return { ok: false, error: msg };
    }
  };

  const handleRatingClick = (clickedRating: FeedbackRating) => {
    if (!user) return; // Require auth

    if (rating === clickedRating) {
      // Deselect
      setRating(null);
      setShowFeedbackModule(false);
      setSelectedReason(null);
      setOtherText("");
      void persistFeedback(null);
    } else {
      // Select new rating
      setRating(clickedRating);
      if (clickedRating === "down") {
        setShowFeedbackModule(true);
      } else {
        setShowFeedbackModule(false);
        setSelectedReason(null);
        setOtherText("");

        // Persist immediately for thumbs up (and surface any error)
        void persistFeedback(clickedRating).then((res) => {
          if (!res.ok) toast.error(t.messages.somethingWentWrong);
        });
      }
    }
  };

  const handleSubmitFeedback = async () => {
    const res = await persistFeedback(
      rating,
      selectedReason,
      selectedReason === "other" ? otherText : undefined
    );

    if (res.ok) {
      toast.success(t.feedback.thankYou);
      setShowFeedbackModule(false);
    } else {
      toast.error(t.messages.somethingWentWrong);
    }
  };

  const handleCloseFeedbackModule = () => {
    setShowFeedbackModule(false);
  };

  return {
    rating,
    showFeedbackModule,
    selectedReason,
    otherText,
    isLoading,
    isAuthenticated: !!user,
    handleRatingClick,
    handleSubmitFeedback,
    handleCloseFeedbackModule,
    setSelectedReason,
    setOtherText,
  };
}

interface MenuFeedbackIconsProps {
  rating: FeedbackRating;
  onRatingClick: (rating: FeedbackRating) => void;
  disabled?: boolean;
}

/**
 * Thumbs Up/Down icons component - renders inline with other action icons
 */
export function MenuFeedbackIcons({
  rating,
  onRatingClick,
  disabled,
}: MenuFeedbackIconsProps) {
  const { t } = useLanguage();

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onRatingClick("up")}
        disabled={disabled}
        className="w-10 h-10 text-stone hover:text-gold hover:bg-gold/5 disabled:opacity-50"
        aria-label={t.menuFeedback.thumbsUp}
      >
        <ThumbsUp
          className={cn("w-5 h-5", rating === "up" && "fill-gold text-gold")}
        />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onRatingClick("down")}
        disabled={disabled}
        className="w-10 h-10 text-stone hover:text-gold hover:bg-gold/5 disabled:opacity-50"
        aria-label={t.menuFeedback.thumbsDown}
      >
        <ThumbsDown
          className={cn("w-5 h-5", rating === "down" && "fill-gold text-gold")}
        />
      </Button>
    </>
  );
}

interface FeedbackModuleProps {
  show: boolean;
  onClose: () => void;
  selectedReason: FeedbackReason | null;
  onReasonChange: (reason: FeedbackReason) => void;
  otherText: string;
  onOtherTextChange: (text: string) => void;
  onSubmit: () => void;
}

/**
 * Contextual feedback module - renders below the action icons row
 */
export function FeedbackModule({
  show,
  onClose,
  selectedReason,
  onReasonChange,
  otherText,
  onOtherTextChange,
  onSubmit,
}: FeedbackModuleProps) {
  const { t } = useLanguage();

  const feedbackReasons: {
    value: FeedbackReason;
    labelKey: keyof typeof t.menuFeedback;
  }[] = [
    { value: "ingredient_authenticity", labelKey: "ingredientAuthenticity" },
    { value: "technique_justification", labelKey: "techniqueJustification" },
    { value: "budget_alignment", labelKey: "budgetAlignment" },
    { value: "cultural_sensitivity", labelKey: "culturalSensitivity" },
    { value: "narrative_cohesion", labelKey: "narrativeCohesion" },
    { value: "other", labelKey: "other" },
  ];

  if (!show) return null;

  return (
    <div className="w-full max-w-md mx-auto bg-card border border-border rounded-lg p-4 sm:p-5 animate-fade-up">
      {/* Header with close button */}
      <div className="flex items-start justify-between mb-3">
        <div>
          <h4 className="font-serif text-base text-charcoal">
            {t.menuFeedback.title}
          </h4>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t.menuFeedback.subtitle}
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-sm text-muted-foreground hover:text-foreground transition-colors"
          aria-label={t.menuFeedback.close}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Radio Options */}
      <RadioGroup
        value={selectedReason || ""}
        onValueChange={(value) => onReasonChange(value as FeedbackReason)}
        className="space-y-2"
      >
        {feedbackReasons.map((reason) => (
          <div key={reason.value} className="flex items-start space-x-3">
            <RadioGroupItem
              value={reason.value}
              id={`reason-${reason.value}`}
              className="mt-0.5"
            />
            <Label
              htmlFor={`reason-${reason.value}`}
              className="text-sm text-foreground leading-snug cursor-pointer"
            >
              {t.menuFeedback[reason.labelKey]}
            </Label>
          </div>
        ))}
      </RadioGroup>

      {/* Other Text Input */}
      {selectedReason === "other" && (
        <div className="mt-3 animate-fade-up">
          <Textarea
            value={otherText}
            onChange={(e) => onOtherTextChange(e.target.value)}
            placeholder={t.menuFeedback.otherPlaceholder}
            className="min-h-[80px] resize-none text-sm"
            maxLength={500}
          />
        </div>
      )}

      {/* Submit Button */}
      <Button
        onClick={onSubmit}
        disabled={
          !selectedReason || (selectedReason === "other" && !otherText.trim())
        }
        className="w-full mt-4 bg-charcoal hover:bg-charcoal/90 text-ivory"
        size="sm"
      >
        {t.menuFeedback.submit}
      </Button>
    </div>
  );
}
