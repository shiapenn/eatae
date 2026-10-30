/** ## Modification Guide: one shared trash control and retention confirmation; mutations stay with callers. */
import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";

export function DeleteMenuDialog({
  paid,
  disabled = false,
  onDelete,
}: {
  paid: boolean;
  disabled?: boolean;
  onDelete: () => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      if (await onDelete()) setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AlertDialog
      open={open}
      onOpenChange={(value) => {
        if (!busy) setOpen(value);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={disabled || busy}
          className="text-stone hover:text-destructive transition-opacity h-8 w-8 sm:h-9 sm:w-9 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          onClick={(event) => event.stopPropagation()}
          aria-label={t.library.deleteMenu}
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t.library.deleteTitle}</AlertDialogTitle>
          <AlertDialogDescription>
            {paid ? t.library.deletePaid : t.library.deleteUnpaid}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t.common.cancel}</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void confirm()}
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {t.library.deleteMenu}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
