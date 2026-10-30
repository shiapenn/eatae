/** ## Modification Guide: ephemeral receipt URL, verified by the owner-only service; never persisted. */
import { useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { validReceiptUrl } from "@/lib/purchasedMenus";

export function PurchaseReceiptLink({ purchaseId }: { purchaseId: string }) {
  const { t } = useLanguage();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let active = true;
    setBusy(true);
    setFailed(false);
    setUrl(null);
    void (async () => {
      try {
        const { data, error } = await supabase.functions.invoke("get-purchase-receipt", {
          body: { purchaseId },
        });
        if (error) throw error;
        if (data?.receipt_url != null && !validReceiptUrl(data.receipt_url))
          throw new Error("invalid_receipt");
        if (active) setUrl(data?.receipt_url ?? null);
      } catch {
        if (active) {
          setFailed(true);
          toast.error(t.purchasedMenus.receiptFailed);
        }
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [purchaseId, attempt, t.purchasedMenus.receiptFailed]);
  if (busy)
    return (
      <span role="status" className="inline-flex h-8 items-center">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="sr-only">{t.common.loading}</span>
      </span>
    );
  if (failed)
    return (
      <Button
        variant="link"
        size="sm"
        className="h-8 px-0"
        onClick={() => setAttempt((value) => value + 1)}
      >
        {t.purchasedMenus.receipt}
        <ExternalLink />
      </Button>
    );
  if (!url) return null;
  return (
    <Button variant="link" size="sm" className="h-8 px-0" asChild>
      <a href={url} target="_blank" rel="noopener noreferrer">
        {t.purchasedMenus.receipt}
        <ExternalLink />
      </a>
    </Button>
  );
}
