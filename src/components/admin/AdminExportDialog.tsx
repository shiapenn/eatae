// AdminExportDialog
//
// ## Modification Guide
// - Layout sizing lives in `src/lib/pdf/renderSpec.ts` and is shared with the
//   user-facing ExportPdfDialog.
// - Full-Menu HTML template: `src/lib/pdf/menuTemplate.ts` (single source of
//   truth shared with the user dialog).
// - Per-dish recipe page template: `src/lib/pdf/dishTemplate.ts`.
// - PDF/JPG capture: `src/lib/pdf/pdfExporter.ts`.
// - Export orchestration lives in `src/hooks/useAdminExport.ts`.
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, Download, ChevronDown, ChevronUp } from "lucide-react";
import type { GeneratedMenu, MenuInput } from "@/types/menu";
import { getTemplatesForAtmosphere } from "@/lib/pdf/templates";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { fillCopy } from "@/lib/localeFormat";
import { useAdminExport, type ExportScope, type ExportFormat } from "@/hooks/useAdminExport";

interface AdminExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menuData: GeneratedMenu;
  inputData: MenuInput;
  menuId: string;
}

export function AdminExportDialog({
  open,
  onOpenChange,
  menuData,
  inputData,
  menuId,
}: AdminExportDialogProps) {
  const { t } = useLanguage();
  const copy = useAdminLanguage();
  const [scope, setScope] = useState<ExportScope>("dishes");
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [showTemplates, setShowTemplates] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");

  const templates = getTemplatesForAtmosphere(inputData.atmosphere, inputData.atmosphereData);

  useEffect(() => {
    if (templates.length > 0 && !selectedTemplate) {
      setSelectedTemplate(templates[0].id);
    }
  }, [templates, selectedTemplate]);

  const currentTemplate = templates.find((tpl) => tpl.id === selectedTemplate) || templates[0];

  const { isExporting, handleExport } = useAdminExport({
    menuData,
    inputData,
    menuId,
    t,
    currentTemplate,
    onComplete: () => onOpenChange(false),
  });

  if (!copy) return null;
  const scopeOptions = [
    {
      value: "dishes",
      label: copy.scopeDishes,
      description: copy.scopeDishesDescription,
      hasTemplates: false,
    },
    {
      value: "menu",
      label: copy.scopeMenu,
      description: copy.scopeMenuDescription,
      hasTemplates: true,
    },
  ];
  const formatOptions = [
    { value: "pdf", label: "PDF", description: copy.pdfDescription },
    { value: "jpg", label: "JPG", description: copy.jpgDescription },
    { value: "json", label: "JSON", description: copy.jsonDescription },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{copy.exportMenu}</DialogTitle>
          <DialogDescription>{copy.exportDescription}</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4 overflow-y-auto flex-1">
          <div className="space-y-3">
            <Label className="text-sm font-medium">{copy.scope}</Label>
            <RadioGroup
              value={scope}
              onValueChange={(v) => {
                setScope(v as ExportScope);
                setShowTemplates(v === "menu");
              }}
              className="space-y-2"
            >
              {scopeOptions.map((option) => {
                const isDisabled = format === "jpg" && option.value === "dishes";
                return (
                  <div key={option.value}>
                    <div
                      className={cn(
                        "flex items-start space-x-3 p-3 rounded-lg border transition-colors",
                        isDisabled && "text-caption cursor-not-allowed",
                        scope === option.value
                          ? "border-gold ring-1 ring-gold/20 bg-gold/5"
                          : "border-border hover:bg-muted/50 active:bg-muted/70 focus-within:ring-2 focus-within:ring-ring"
                      )}
                    >
                      <RadioGroupItem
                        value={option.value}
                        id={`scope-${option.value}`}
                        className="mt-0.5"
                        disabled={isDisabled}
                      />
                      <Label htmlFor={`scope-${option.value}`} className="flex-1 cursor-pointer">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{option.label}</span>
                          {option.hasTemplates && scope === "menu" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={copy.toggleTemplates}
                              className="h-6 px-2 text-xs"
                              onClick={(e) => {
                                e.preventDefault();
                                setShowTemplates(!showTemplates);
                              }}
                            >
                              {showTemplates ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </Button>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                      </Label>
                    </div>

                    {option.value === "menu" &&
                      scope === "menu" &&
                      showTemplates &&
                      (format === "pdf" || format === "jpg") && (
                        <div className="mt-2 pl-8">
                          <ScrollArea className="w-full">
                            <div className="flex gap-2 pb-2">
                              {templates.map((template) => (
                                <button
                                  key={template.id}
                                  type="button"
                                  onClick={() => setSelectedTemplate(template.id)}
                                  className={cn(
                                    "flex-shrink-0 w-28 p-2 rounded-lg border text-left transition-all",
                                    selectedTemplate === template.id
                                      ? "border-gold ring-2 ring-gold/20 bg-gold/5"
                                      : "border-border hover:border-gold/50 hover:bg-muted/50 active:border-gold/50 active:bg-muted/50"
                                  )}
                                >
                                  <div
                                    className="h-8 rounded-md mb-1.5 border"
                                    style={{ background: template.background }}
                                  />
                                  <p className="text-xs font-medium truncate">{template.name}</p>
                                  {template.seasonName !== "Standard" && (
                                    <p className="text-xs text-muted-foreground truncate">
                                      {template.seasonName} · {template.moodName}
                                    </p>
                                  )}
                                </button>
                              ))}
                            </div>
                          </ScrollArea>
                          <p className="text-xs text-muted-foreground mt-1">
                            {fillCopy(copy.availableTemplates, { count: templates.length })}
                          </p>
                        </div>
                      )}
                  </div>
                );
              })}
            </RadioGroup>
          </div>

          <div className="space-y-3">
            <Label className="text-sm font-medium">{copy.format}</Label>
            <RadioGroup
              value={format}
              onValueChange={(v) => {
                const newFormat = v as ExportFormat;
                setFormat(newFormat);
                if (newFormat === "jpg" && scope !== "menu") {
                  setScope("menu");
                  setShowTemplates(true);
                }
              }}
              className="space-y-2"
            >
              {formatOptions.map((option) => (
                <div
                  key={option.value}
                  className={cn(
                    "flex items-start space-x-3 p-3 rounded-lg border transition-colors",
                    format === option.value
                      ? "border-gold ring-1 ring-gold/20 bg-gold/5"
                      : "border-border hover:bg-muted/50 active:bg-muted/70 focus-within:ring-2 focus-within:ring-ring"
                  )}
                >
                  <RadioGroupItem
                    value={option.value}
                    id={`format-${option.value}`}
                    className="mt-0.5"
                  />
                  <Label htmlFor={`format-${option.value}`} className="flex-1 cursor-pointer">
                    <span className="font-medium">{option.label}</span>
                    <p className="text-xs text-muted-foreground mt-0.5">{option.description}</p>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>
        </div>

        <DialogFooter className="flex-shrink-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isExporting}>
            {copy.cancel}
          </Button>
          <Button variant="hero" onClick={() => handleExport(scope, format)} disabled={isExporting}>
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                {copy.exporting}
              </>
            ) : (
              <>
                <Download className="h-4 w-4 mr-2" />
                {copy.export}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
