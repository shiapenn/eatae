/**
 * ## Modification Guide
 * Design: existing semantic components. Copy: i18n/admin locale JSON only.
 * Data: lazy locale modules; English fallback does not invent monetization data.
 */
import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import type en from "@/i18n/admin/en.json";
export function useAdminLanguage() {
  const { language } = useLanguage();
  const [copy, setCopy] = useState<typeof en | null>(null);
  useEffect(() => {
    let active = true;
    (language === "zh" ? import("@/i18n/admin/zh.json") : import("@/i18n/admin/en.json"))
      .catch(() => import("@/i18n/admin/en.json"))
      .then((module) => {
        if (active) setCopy(module.default);
      });
    return () => {
      active = false;
    };
  }, [language]);
  return copy;
}
