/** ## Modification Guide: ephemeral receipt URL, verified by the owner-only service; never persisted. */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/i18n/LanguageContext";
import { ReceiptButton } from "@/components/ReceiptButton";
import { validReceiptUrl } from "@/lib/purchasedMenus";
import { createReceiptCache } from "@/lib/purchaseReceiptCache";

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
    try {
      let url = cache.current.get(purchaseId);
      if (!url) {
        const { data, error } = await supabase.functions.invoke("get-purchase-receipt", {
          body: { purchaseId },
        });
        if (error || !validReceiptUrl(data?.receipt_url)) throw new Error("receipt_unavailable");
        url = data.receipt_url as string;
        cache.current.set(purchaseId, url);
      }
      tab.location.href = url;
    } catch {
      tab.close();
      toast.error(t.purchasedMenus.receiptFailed);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return <ReceiptButton busy={busy} onClick={() => void openReceipt()} />;
}
