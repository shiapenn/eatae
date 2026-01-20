// Delete Account Feedback Dialog
// Step 1: Collect optional feedback before deletion

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Heart } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

interface DeleteFeedbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedFeedback: string[];
  onSelectedFeedbackChange: (feedback: string[]) => void;
  otherFeedback: string;
  onOtherFeedbackChange: (value: string) => void;
  onContinue: () => void;
}

const FEEDBACK_OPTIONS = [
  { id: 'better_alternative', labelKey: 'betterAlternative' },
  { id: 'too_expensive', labelKey: 'tooExpensive' },
  { id: 'dont_use_anymore', labelKey: 'dontUseAnymore' },
  { id: 'missing_features', labelKey: 'missingFeatures' },
];

export function DeleteFeedbackDialog({
  open,
  onOpenChange,
  selectedFeedback,
  onSelectedFeedbackChange,
  otherFeedback,
  onOtherFeedbackChange,
  onContinue,
}: DeleteFeedbackDialogProps) {
  const { t } = useLanguage();

  const handleFeedbackToggle = (id: string) => {
    if (selectedFeedback.includes(id)) {
      onSelectedFeedbackChange(selectedFeedback.filter(f => f !== id));
    } else {
      onSelectedFeedbackChange([...selectedFeedback, id]);
    }
  };

  const getFeedbackLabel = (labelKey: string): string => {
    const labels: Record<string, string> = {
      betterAlternative: t.deleteAccount?.feedbackBetterAlternative || 'Found a better alternative',
      tooExpensive: t.deleteAccount?.feedbackTooExpensive || 'Too expensive',
      dontUseAnymore: t.deleteAccount?.feedbackDontUseAnymore || "Don't use the service anymore",
      missingFeatures: t.deleteAccount?.feedbackMissingFeatures || 'Missing features I need',
    };
    return labels[labelKey] || labelKey;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-serif text-charcoal flex items-center gap-2">
            {t.deleteAccount?.feedbackTitle || "We're sorry to see you go"} 
            <Heart className="w-5 h-5 text-destructive" />
          </DialogTitle>
          <DialogDescription className="text-stone leading-relaxed">
            {t.deleteAccount?.feedbackDescription || 
              "Thank you for being a part of my journey. Saying goodbye is never easy, and it's with a heavy heart that I have to part ways. I truly hope our paths cross again, somewhere, someday."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <p className="text-sm text-charcoal font-medium">
            {t.deleteAccount?.feedbackPrompt || 'Help us improve by sharing why you\'re leaving (optional):'}
          </p>
          
          <div className="space-y-3">
            {FEEDBACK_OPTIONS.map((option) => (
              <div key={option.id} className="flex items-center space-x-3">
                <Checkbox
                  id={option.id}
                  checked={selectedFeedback.includes(option.id)}
                  onCheckedChange={() => handleFeedbackToggle(option.id)}
                />
                <Label 
                  htmlFor={option.id} 
                  className="text-sm text-charcoal cursor-pointer"
                >
                  {getFeedbackLabel(option.labelKey)}
                </Label>
              </div>
            ))}
            
            {/* Other option with text input */}
            <div className="space-y-2">
              <div className="flex items-center space-x-3">
                <Checkbox
                  id="other"
                  checked={selectedFeedback.includes('other')}
                  onCheckedChange={() => handleFeedbackToggle('other')}
                />
                <Label 
                  htmlFor="other" 
                  className="text-sm text-charcoal cursor-pointer"
                >
                  {t.deleteAccount?.feedbackOther || 'Other'}:
                </Label>
              </div>
              {selectedFeedback.includes('other') && (
                <Input
                  value={otherFeedback}
                  onChange={(e) => onOtherFeedbackChange(e.target.value)}
                  placeholder={t.deleteAccount?.feedbackOtherPlaceholder || 'Tell us more...'}
                  className="ml-7 h-10 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                  maxLength={500}
                />
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t.common?.cancel || 'Cancel'}
          </Button>
          <Button
            variant="destructive"
            onClick={onContinue}
          >
            {t.deleteAccount?.continueToDelete || 'Continue to Deletion'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
