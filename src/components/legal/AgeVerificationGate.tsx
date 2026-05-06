import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertCircle, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

interface AgeVerificationGateProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVerified: () => void;
}

const MIN_AGE = 16;
const CURRENT_YEAR = new Date().getFullYear();
const MIN_BIRTH_YEAR = CURRENT_YEAR - MIN_AGE; // 2010 for 2026
const START_YEAR = 1920;

// Generate years from 1920 to (current year - 16) in descending order
const birthYears = Array.from(
  { length: MIN_BIRTH_YEAR - START_YEAR + 1 },
  (_, i) => MIN_BIRTH_YEAR - i
);

export function AgeVerificationGate({ open, onOpenChange, onVerified }: AgeVerificationGateProps) {
  const { t } = useLanguage();
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedYear("");
      setError(null);
    }
  }, [open]);

  const handleSubmit = () => {
    if (!selectedYear) {
      setError(t.legal.pleaseSelectYear);
      return;
    }

    const birthYear = parseInt(selectedYear, 10);
    const age = CURRENT_YEAR - birthYear;

    if (age < MIN_AGE) {
      setError(t.legal.mustBe16);
      return;
    }

    setIsVerifying(true);

    // Store verification in localStorage
    localStorage.setItem("age_verified", "true");
    localStorage.setItem("age_verified_at", new Date().toISOString());

    setTimeout(() => {
      setIsVerifying(false);
      onVerified();
      onOpenChange(false);
    }, 500);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl text-foreground flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-primary" />
            {t.legal.ageVerificationTitle}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {t.legal.ageVerificationSubtitle}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label htmlFor="birth-year" className="text-sm text-foreground">
              {t.legal.birthYear}
            </Label>
            <Select
              value={selectedYear}
              onValueChange={(value) => {
                setSelectedYear(value);
                setError(null);
              }}
            >
              <SelectTrigger
                id="birth-year"
                className="h-12 bg-background border-border focus:border-primary"
              >
                <SelectValue placeholder={t.legal.selectBirthYear} />
              </SelectTrigger>
              <SelectContent className="max-h-[200px]">
                {birthYears.map((year) => (
                  <SelectItem key={year} value={year.toString()}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}

          <Button
            variant="hero"
            size="lg"
            className="w-full"
            onClick={handleSubmit}
            disabled={!selectedYear || isVerifying}
          >
            {isVerifying ? t.common.loading : t.legal.verifyAge}
          </Button>

          <p className="text-center text-xs text-muted-foreground">{t.legal.ageVerificationNote}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Hook to check if age verification is needed
export function useAgeVerification() {
  const [isVerified, setIsVerified] = useState<boolean>(() => {
    return localStorage.getItem("age_verified") === "true";
  });

  const verify = () => {
    setIsVerified(true);
  };

  return { isVerified, verify };
}
