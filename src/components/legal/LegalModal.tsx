import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useLanguage } from "@/i18n/LanguageContext";
import { LegalText } from "./LegalText";

interface LegalSection {
  heading: string;
  content: string;
}

interface LegalContent {
  title: string;
  lastUpdated: string;
  sections: LegalSection[];
  markdown?: string;
}

interface LegalModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: {
    en: LegalContent;
    zh: LegalContent;
  };
}

export function LegalModal({ open, onOpenChange, content }: LegalModalProps) {
  const { language, t } = useLanguage();
  const localizedContent = language === "zh" ? content.zh : content.en;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[800px] max-h-[90vh] p-0 gap-0">
        <DialogHeader className="px-6 py-4 border-b border-border">
          <DialogTitle className="font-serif text-2xl text-foreground">
            {localizedContent.title}
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            {t.legal.lastUpdated}: {localizedContent.lastUpdated}
          </p>
        </DialogHeader>

        <ScrollArea className="flex-1 max-h-[60vh]">
          <div className="px-6 py-4 space-y-6">
            {localizedContent.markdown && <LegalText text={localizedContent.markdown} markdown />}
            {localizedContent.sections.map((section, index) => (
              <div key={index} className="space-y-2">
                <h3 className="font-serif text-lg font-semibold text-foreground">
                  {section.heading}
                </h3>
                <div className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                  <LegalText text={section.content} />
                </div>
              </div>
            ))}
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
