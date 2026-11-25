/** ## Modification Guide: ephemeral receipt URL, verified by the owner-only service; never persisted. */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/i18n/LanguageContext";
import { ReceiptButton } from "@/components/ReceiptButton";
import { fillCopy } from "@/lib/localeFormat";
import { validReceiptUrl } from "@/lib/purchasedMenus";
import { createReceiptCache } from "@/lib/purchaseReceiptCache";
import { readServiceFailure } from "@/lib/serviceErrors";

export function PurchaseReceiptLink({ purchaseId }: { purchaseId: string }) {
  const { t } = useLanguage();
  const cache = useRef(createReceiptCache());
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const memory = cache.current;
    return () => memory.clear();
  }, []);
  const openReceipt = async () => {
    if (pending.current) return;
    // Must happen before any await so mobile Safari permits the popup.
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      toast.error(t.purchasedMenus.receiptFailed);
      return;
    }
    tab.opener = null;
    pending.current = true;
    setBusy(true);
    let reference: string | null = null;
    try {
      let url = cache.current.get(purchaseId);
      if (!url) {
        const { data, error } = await supabase.functions.invoke("get-purchase-receipt", {
          body: { purchaseId },
        });
        if (error || !validReceiptUrl(data?.receipt_url)) {
          const failure = await readServiceFailure(error, data);
          reference =
            !failure.reference.startsWith("L-") && /^[A-Z0-9-]{8,24}$/.test(failure.reference)
              ? failure.reference
              : null;
          throw new Error("receipt_unavailable");
        }
        url = data.receipt_url as string;
        cache.current.set(purchaseId, url);
      }
      // Navigate the synchronously opened tab and let the browser handle inline view or attachment download;
      // never close the tab on success so a forced PDF download never looks like an error.
      if (!tab.closed) {
        tab.location.href = url;
      }
    } catch {
      if (!tab.closed) {
        tab.close();
      }
      const message = reference
        ? `${t.purchasedMenus.receiptFailed} ${fillCopy(t.checkoutReturn.reference, { id: reference })}`
        : t.purchasedMenus.receiptFailed;
      toast.error(message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return <ReceiptButton busy={busy} onClick={() => void openReceipt()} />;
}
