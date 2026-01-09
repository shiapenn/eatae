import { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useLanguage } from '@/i18n/LanguageContext';
import { LegalModal } from './LegalModal';
import { termsContent, privacyContent } from '@/content/legal';

interface TermsAcceptanceProps {
  onAcceptanceChange: (accepted: boolean) => void;
  className?: string;
}

export function TermsAcceptance({ onAcceptanceChange, className }: TermsAcceptanceProps) {
  const { t } = useLanguage();
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const handleTermsChange = (checked: boolean) => {
    setTermsAccepted(checked);
    onAcceptanceChange(checked && privacyAccepted && ageConfirmed);
  };

  const handlePrivacyChange = (checked: boolean) => {
    setPrivacyAccepted(checked);
    onAcceptanceChange(termsAccepted && checked && ageConfirmed);
  };

  const handleAgeChange = (checked: boolean) => {
    setAgeConfirmed(checked);
    onAcceptanceChange(termsAccepted && privacyAccepted && checked);
  };

  return (
    <div className={className}>
      <div className="space-y-3 p-4 bg-muted/50 rounded-lg border border-border">
        <div className="flex items-start gap-3">
          <Checkbox
            id="terms-checkbox"
            checked={termsAccepted}
            onCheckedChange={(checked) => handleTermsChange(checked === true)}
            className="mt-0.5"
          />
          <Label htmlFor="terms-checkbox" className="text-sm text-foreground cursor-pointer">
            {t.legal.iAgreeToThe}{' '}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setShowTermsModal(true);
              }}
              className="text-primary hover:text-primary/80 underline underline-offset-2"
            >
              {t.legal.termsOfService}
            </button>
          </Label>
        </div>

        <div className="flex items-start gap-3">
          <Checkbox
            id="privacy-checkbox"
            checked={privacyAccepted}
            onCheckedChange={(checked) => handlePrivacyChange(checked === true)}
            className="mt-0.5"
          />
          <Label htmlFor="privacy-checkbox" className="text-sm text-foreground cursor-pointer">
            {t.legal.iAgreeToThe}{' '}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setShowPrivacyModal(true);
              }}
              className="text-primary hover:text-primary/80 underline underline-offset-2"
            >
              {t.legal.privacyPolicy}
            </button>
          </Label>
        </div>

        <div className="flex items-start gap-3">
          <Checkbox
            id="age-checkbox"
            checked={ageConfirmed}
            onCheckedChange={(checked) => handleAgeChange(checked === true)}
            className="mt-0.5"
          />
          <Label htmlFor="age-checkbox" className="text-sm text-foreground cursor-pointer">
            {t.legal.iAm16OrOlder}
          </Label>
        </div>
      </div>

      <LegalModal
        open={showTermsModal}
        onOpenChange={setShowTermsModal}
        content={termsContent}
      />

      <LegalModal
        open={showPrivacyModal}
        onOpenChange={setShowPrivacyModal}
        content={privacyContent}
      />
    </div>
  );
}
