/** ## Modification Guide: one outline receipt presentation; owners supply a URL or click-only loader. */
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { fillCopy } from "@/lib/localeFormat";
import { validReceiptUrl } from "@/lib/purchasedMenus";

export function ReceiptButton({
  href,
  onClick,
  busy = false,
}: {
  href?: string | null;
  onClick?: () => void;
  busy?: boolean;
}) {
  const { t } = useLanguage();
  const label = fillCopy(t.common.opensNewWindow, { label: t.purchasedMenus.receipt });
  const content = (
    <>
      {t.purchasedMenus.receipt}
      {busy ? <Loader2 aria-hidden className="animate-spin" /> : <ExternalLink aria-hidden />}
    </>
  );
  if (href) {
    if (!validReceiptUrl(href)) return null;
    return (
      <Button variant="outline" size="sm" asChild>
        <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>
          {content}
        </a>
      </Button>
    );
  }
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      aria-busy={busy}
      aria-label={label}
      onClick={onClick}
    >
      {content}
    </Button>
  );
}
