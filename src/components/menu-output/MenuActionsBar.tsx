/** ## Modification Guide: owner Export/Share, shared Save only; no unsaved lifecycle. */
import { Download, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareMenuPopover } from "@/components/ShareMenuPopover";
import { MenuFeedbackIcons, FeedbackModule, useMenuFeedback } from "@/components/MenuFeedback";
import type { GeneratedMenu, MenuInput } from "@/types/menu";
import { useLanguage } from "@/i18n/LanguageContext";
export function MenuActionsBar({
  menu,
  input,
  menuId,
  isSaving,
  onSave,
  onExport,
  feedbackState,
  canCollectMenuFeedback,
  isOwner = true,
}: {
  menu: GeneratedMenu;
  input: MenuInput;
  menuId?: string;
  isSaving: boolean;
  onSave: () => void;
  onExport: () => void;
  feedbackState: ReturnType<typeof useMenuFeedback>;
  canCollectMenuFeedback: boolean;
  isOwner?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <div className="space-y-4 pt-8">
      <div className="flex flex-col gap-3">
        {isOwner ? (
          <>
            <Button variant="hero" size="lg" className="w-full gap-2" onClick={onExport}>
              <Download className="w-4 h-4" />
              {t.menuOutput.exportPdf}
            </Button>
            <ShareMenuPopover menu={menu} input={input} menuId={menuId} />
          </>
        ) : (
          <Button
            variant="hero"
            size="lg"
            className="w-full gap-2"
            onClick={onSave}
            disabled={isSaving}
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {t.menuOutput.saveMenu}
          </Button>
        )}
      </div>
      {canCollectMenuFeedback && (
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center justify-center gap-2">
            <MenuFeedbackIcons
              rating={feedbackState.rating}
              onRatingClick={feedbackState.handleRatingClick}
            />
          </div>
          <FeedbackModule
            show={feedbackState.showFeedbackModule}
            onClose={feedbackState.handleCloseFeedbackModule}
            selectedReason={feedbackState.selectedReason}
            onReasonChange={feedbackState.setSelectedReason}
            otherText={feedbackState.otherText}
            onOtherTextChange={feedbackState.setOtherText}
            onSubmit={feedbackState.handleSubmitFeedback}
          />
        </div>
      )}
    </div>
  );
}
