import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useLanguage } from "@/i18n/LanguageContext";
import { LegalText } from "./LegalText";
import { formatLegalDate, type LegalLanguage, type LegalVersion } from "@/content/legal/registry";

interface LegalModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: Record<LegalLanguage, LegalVersion>;
}

export function LegalModal({ open, onOpenChange, content }: LegalModalProps) {
  const { language, t } = useLanguage();
  const version = language === "zh" ? content.zh : content.en;
  const localizedContent = version.content;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[800px] max-h-content-viewport p-0 gap-0">
        <DialogHeader className="px-6 py-4 border-b border-border">
          <DialogTitle className="font-serif text-2xl text-foreground">
            {localizedContent.title}
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            {t.legal.lastUpdated}: {formatLegalDate(version.id, language)}
          </p>
        </DialogHeader>

        <ScrollArea className="flex-1 max-h-picker-viewport">
          <div className="px-6 py-4 space-y-6">
            <LegalText text={localizedContent.markdown} markdown />
          </div>
        </ScrollArea>

        <div className="px-6 py-4 border-t border-border flex justify-end gap-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button variant="hero" onClick={() => onOpenChange(false)}>
            {t.legal.iUnderstand}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
