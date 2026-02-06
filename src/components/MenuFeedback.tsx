/**
 * ## Modification Guide
 * 1. Design Tweak: Update styles via Tailwind classes, colors from design tokens
 * 2. Logic Swap: Modify the feedback submission logic or add API integration
 * 3. Data Source: localStorage for persistence (saved menus), console.log for submission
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

type FeedbackRating = "up" | "down" | null;
type FeedbackReason =
  | "ingredient_authenticity"
  | "technique_justification"
  | "budget_alignment"
  | "cultural_sensitivity"
  | "narrative_cohesion"
  | "other";

const STORAGE_KEY_PREFIX = "menu_feedback_";

interface StoredFeedback {
  rating: FeedbackRating;
  reason?: FeedbackReason;
  otherText?: string;
}

/**
 * Hook to manage menu feedback state
 */
export function useMenuFeedback(menuId: string, isSaved: boolean) {
  const [rating, setRating] = useState<FeedbackRating>(null);
  const [showFeedbackModule, setShowFeedbackModule] = useState(false);
  const [selectedReason, setSelectedReason] = useState<FeedbackReason | null>(null);
  const [otherText, setOtherText] = useState("");

  // Load persisted feedback for saved menus
  useEffect(() => {
    if (isSaved) {
      const stored = localStorage.getItem(`${STORAGE_KEY_PREFIX}${menuId}`);
      if (stored) {
        try {
          const parsed: StoredFeedback = JSON.parse(stored);
          setRating(parsed.rating);
          if (parsed.reason) setSelectedReason(parsed.reason);
          if (parsed.otherText) setOtherText(parsed.otherText);
        } catch (e) {
          console.warn("Failed to parse stored feedback:", e);
        }
      }
    }
  }, [menuId, isSaved]);

  // Persist feedback when saved
  const persistFeedback = (newRating: FeedbackRating, reason?: FeedbackReason, text?: string) => {
    if (isSaved) {
      const data: StoredFeedback = { rating: newRating };
      if (reason) data.reason = reason;
      if (text) data.otherText = text;
      localStorage.setItem(`${STORAGE_KEY_PREFIX}${menuId}`, JSON.stringify(data));
    }
  };

  const handleRatingClick = (clickedRating: FeedbackRating) => {
    if (rating === clickedRating) {
      // Deselect
      setRating(null);
      setShowFeedbackModule(false);
      setSelectedReason(null);
      setOtherText("");
      persistFeedback(null);
    } else {
      // Select new rating
      setRating(clickedRating);
      if (clickedRating === "down") {
        setShowFeedbackModule(true);
      } else {
        setShowFeedbackModule(false);
        setSelectedReason(null);
        setOtherText("");
      }
      persistFeedback(clickedRating);
    }
  };

  const handleSubmitFeedback = () => {
    const feedbackData = {
      menuId,
      rating,
      reason: selectedReason,
      otherText: selectedReason === "other" ? otherText : undefined,
      timestamp: new Date().toISOString(),
    };
    console.log("Menu Feedback Submitted:", feedbackData);
    persistFeedback(rating, selectedReason || undefined, selectedReason === "other" ? otherText : undefined);
    setShowFeedbackModule(false);
  };

  const handleCloseFeedbackModule = () => {
    setShowFeedbackModule(false);
  };

  return {
    rating,
    showFeedbackModule,
    selectedReason,
    otherText,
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
}

/**
 * Thumbs Up/Down icons component - renders inline with other action icons
 */
export function MenuFeedbackIcons({ rating, onRatingClick }: MenuFeedbackIconsProps) {
  const { t } = useLanguage();

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onRatingClick("up")}
        className="w-10 h-10 text-stone hover:text-gold hover:bg-gold/5"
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
        className="w-10 h-10 text-stone hover:text-gold hover:bg-gold/5"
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

  const feedbackReasons: { value: FeedbackReason; labelKey: keyof typeof t.menuFeedback }[] = [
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
          <h4 className="font-serif text-base text-charcoal">{t.menuFeedback.title}</h4>
          <p className="text-xs text-muted-foreground mt-0.5">{t.menuFeedback.subtitle}</p>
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
        disabled={!selectedReason || (selectedReason === "other" && !otherText.trim())}
        className="w-full mt-4 bg-charcoal hover:bg-charcoal/90 text-ivory"
        size="sm"
      >
        {t.menuFeedback.submit}
      </Button>
    </div>
  );
}
