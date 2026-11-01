/** ## Modification Guide: refunds are requested by email only (no self-service button); copy from locale files, address from the shared contact setting. */
import { Link } from "react-router-dom";
import { CONTACT_HREF, SITE_CONTACT } from "@/config/contact";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";

export function RefundRequestNote({ className }: { className?: string }) {
  const { t } = useLanguage();
  const [before, after = ""] = t.cancellation.refundHowTo.split("{{email}}");
  return (
    <p className={cn("text-xs text-stone", className)}>
      {before}
      <a href={CONTACT_HREF} className="text-foreground underline hover:text-foreground/80">
        {SITE_CONTACT.email}
      </a>
      {after}{" "}
      <Link to="/legal/refund" className="text-foreground underline hover:text-foreground/80">
        {t.cancellation.viewRefundPolicy}
      </Link>
    </p>
  );
}
