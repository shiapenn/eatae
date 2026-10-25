import { Download, RefreshCw, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ShareMenuPopover } from "@/components/ShareMenuPopover";
import { MenuFeedbackIcons, FeedbackModule, useMenuFeedback } from "@/components/MenuFeedback";

import { GeneratedMenu, MenuInput } from "@/types/menu";
import { useLanguage } from "@/i18n/LanguageContext";

interface MenuActionsBarProps {
  menu: GeneratedMenu;
  input: MenuInput;
  menuId?: string;
  user: unknown;
  isSaving: boolean;
  canSave: boolean;
  menuSavedThisSession: boolean;
  isRegenerating: boolean;
  onSave: () => void;
  onExport: () => void;
  onRegenerate: () => void;
  feedbackState: ReturnType<typeof useMenuFeedback>;
  canCollectMenuFeedback: boolean;
  isOwner?: boolean;
}

export function MenuActionsBar({
  menu,
  input,
  menuId,
  user,
  isSaving,
  canSave,
  menuSavedThisSession,
  isRegenerating,
  onSave,
  onExport,
  onRegenerate,
  feedbackState,
  canCollectMenuFeedback,
  isOwner = true,
}: MenuActionsBarProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-3 sm:space-y-4 pt-6 sm:pt-8">
      <div className="flex flex-col gap-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="w-full">
              <Button
                variant="hero"
                size="lg"
                className="w-full"
                onClick={onSave}
                disabled={isSaving || (!canSave && !!user)}
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 mr-2" />
                )}
                {menuSavedThisSession ? t.menuOutput.saved : t.menuOutput.saveMenu}
              </Button>
            </div>
          </TooltipTrigger>
          {!canSave && menuSavedThisSession && (
            <TooltipContent>
              <p>{t.menuOutput.alreadySaved}</p>
            </TooltipContent>
          )}
        </Tooltip>
        {isOwner && (
          <Button
            variant="outline"
            size="lg"
            className="w-full border-stone/20 hover:border-gold font-serif gap-2"
            onClick={onExport}
          >
            <Download className="w-4 h-4" />
            {t.menuOutput.exportPdf}
          </Button>
        )}
      </div>

      <div className="flex flex-col items-center gap-4">
        <div className="flex items-center justify-center gap-2">
          {canCollectMenuFeedback && (
            <MenuFeedbackIcons
              rating={feedbackState.rating}
              onRatingClick={feedbackState.handleRatingClick}
            />
          )}
          {isOwner && <ShareMenuPopover menu={menu} input={input} menuId={menuId} />}
          {isOwner && !(user && menuSavedThisSession) && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="iconAction"
                  size="icon"
                  className="w-10 h-10"
                  onClick={onRegenerate}
                  disabled={isRegenerating}
                  aria-label={t.menuOutput.regenerateHint}
                >
                  {isRegenerating ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-5 h-5" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{t.menuOutput.regenerateHint}</p>
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {canCollectMenuFeedback && (
          <FeedbackModule
            show={feedbackState.showFeedbackModule}
            onClose={feedbackState.handleCloseFeedbackModule}
            selectedReason={feedbackState.selectedReason}
            onReasonChange={feedbackState.setSelectedReason}
            otherText={feedbackState.otherText}
            onOtherTextChange={feedbackState.setOtherText}
            onSubmit={feedbackState.handleSubmitFeedback}
          />
        )}
      </div>
    </div>
  );
}
