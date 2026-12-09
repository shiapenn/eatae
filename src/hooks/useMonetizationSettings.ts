import { useContext, useRef } from "react";
import { QueryClient, QueryClientContext, useQuery } from "@tanstack/react-query";
import { PADDLE_LIVEMODE } from "@/config/paddle";
import { applyPlanCopy } from "@/i18n/planCopy";
import { supabase } from "@/integrations/supabase/client";

export interface TriggerCopy {
  title: string;
  description: string;
  cta: string;
}

export interface MonetizationSettingsState {
  menuPassEnabled: boolean;
  subscriptionEnabled: boolean;
  menuPassPriceCents: number;
  menuPassCurrency: string;
  menuPassDisplayName: { en: string; zh: string };
  isTriggerEnabled: (id: string) => boolean;
  getTriggerOffers: (id: string) => string[];
  getTriggerCopy: (id: string, lang: "en" | "zh") => TriggerCopy;
  loading: boolean;
}

const DEFAULT_OFFERS: Record<string, string[]> = {
  premium_equipment: ["subscription"],
  complex_preferences: ["subscription"],
  menu_generation_limit: ["subscription"],
  recipe_access: ["menu_pass", "subscription"],
  pdf_export: ["menu_pass", "subscription"],
  pdf_limit: ["menu_pass", "subscription"],
};

const DEFAULT_TRIGGER_COPY: Record<
  string,
  {
    title: { en: string; zh: string };
    description: { en: string; zh: string };
    cta: { en: string; zh: string };
  }
> = {
  premium_equipment: {
    title: { en: "Professional Equipment Detected", zh: "检测到专业烹饪设备" },
    description: {
      en: "Professional equipment deserves professional recipes. Upgrade for technique-optimized menus.",
      zh: "专业设备需要专业食谱支持。升级解锁针对专业设备优化的菜单与技巧。",
    },
    cta: { en: "Upgrade for Pro Techniques", zh: "升级解锁专业技巧" },
  },
  complex_preferences: {
    title: { en: "Advanced Dietary Needs", zh: "多项饮食偏好设置" },
    description: {
      en: "You've configured advanced dietary requirements. Upgrade to ensure perfect compliance in every recipe.",
      zh: "您已配置高级饮食偏好。升级解锁完整食谱，确保每道菜品完美契合您的需求。",
    },
    cta: { en: "Upgrade for Full Compliance", zh: "升级解锁专属定制" },
  },
  menu_generation_limit: {
    title: { en: "Unlock More Menus", zh: "解锁更多菜单生成" },
    description: {
      en: "You've reached your weekly menu limit. Upgrade to Home Chef for {homeChefMenus} menu generations per week.",
      zh: "您已达到本周免费菜单生成上限。升级至 Home Chef 每周可生成 {homeChefMenus} 份菜单。",
    },
    cta: { en: "Upgrade to Home Chef", zh: "升级至 Home Chef" },
  },
  recipe_access: {
    title: { en: "Unlock Full Recipes", zh: "解锁完整食谱" },
    description: {
      en: "Get complete recipes with precise ingredients, step-by-step techniques, and chef's tips.",
      zh: "获取包含精准配料、步骤技巧和主厨私房建议的完整食谱。",
    },
    cta: { en: "Unlock Full Recipes", zh: "解锁完整食谱" },
  },
  pdf_export: {
    title: { en: "Export More PDFs", zh: "导出菜单 PDF" },
    description: {
      en: "Export print-ready fine dining menu cards and complete recipe packs with true vector typography.",
      zh: "导出可直接打印的高清精美菜单卡与完整食谱集，支持矢量字体与自适应排版。",
    },
    cta: { en: "Export High-Res PDF", zh: "导出高清 PDF" },
  },
  pdf_limit: {
    title: { en: "Need More PDFs?", zh: "需要更多 PDF 导出？" },
    description: {
      en: "You've reached your weekly PDF limit. Upgrade for higher limits or unlock this menu permanently.",
      zh: "您已达到本周 PDF 导出额度。升级更高方案或单次解锁本份菜单。",
    },
    cta: { en: "Upgrade for More PDFs", zh: "升级增加导出额度" },
  },
};

interface MonetizationQueryData {
  settingsMap: Map<string, unknown> | null;
  catalogMenuPass: {
    amountCents: number;
    currency: string;
  } | null;
}

async function fetchPublicMonetizationSettings(): Promise<MonetizationQueryData> {
  let settingsMap: Map<string, unknown> | null = null;
  let catalogMenuPass: { amountCents: number; currency: string } | null = null;

  try {
    const [settingsRes, catalogRes] = await Promise.all([
      supabase.from("app_settings").select("key, value").eq("is_public", true),
      supabase.rpc("get_public_catalog", { p_currency: "USD", p_livemode: PADDLE_LIVEMODE }),
    ]);

    if (!settingsRes.error && settingsRes.data) {
      settingsMap = new Map(settingsRes.data.map((row) => [row.key, row.value]));
    }
    if (!catalogRes.error && Array.isArray(catalogRes.data)) {
      const mp = catalogRes.data.find(
        (row) => row.product_key === "menu_pass" && row.cycle === "one_time"
      );
      if (mp && typeof mp.amount_cents === "number" && mp.amount_cents > 0) {
        catalogMenuPass = {
          amountCents: mp.amount_cents,
          currency: typeof mp.currency === "string" && mp.currency ? mp.currency : "USD",
        };
      }
    }
  } catch {
    // Fall back gracefully to app_settings / compile-time defaults
  }

  return { settingsMap, catalogMenuPass };
}

export function useMonetizationSettings(): MonetizationSettingsState {
  const existingClient = useContext(QueryClientContext);
  const fallbackClientRef = useRef<QueryClient | null>(null);
  if (!existingClient && !fallbackClientRef.current) {
    fallbackClientRef.current = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
  }

  const { data, isPending } = useQuery(
    {
      queryKey: ["monetization-settings", PADDLE_LIVEMODE],
      queryFn: fetchPublicMonetizationSettings,
      staleTime: 60_000,
      retry: false,
    },
    existingClient ?? fallbackClientRef.current ?? undefined
  );

  const settingsMap = data?.settingsMap ?? null;
  const catalogMenuPass = data?.catalogMenuPass ?? null;
  const loading = isPending;

  const getBool = (key: string, fallback: boolean): boolean => {
    if (!settingsMap || !settingsMap.has(key)) return fallback;
    const v = settingsMap.get(key);
    return typeof v === "boolean" ? v : fallback;
  };

  const getNumber = (key: string, fallback: number): number => {
    if (!settingsMap || !settingsMap.has(key)) return fallback;
    const v = settingsMap.get(key);
    return typeof v === "number" ? v : fallback;
  };

  const getString = (key: string, fallback: string): string => {
    if (!settingsMap || !settingsMap.has(key)) return fallback;
    const v = settingsMap.get(key);
    return typeof v === "string" ? v : fallback;
  };

  const getI18n = (
    key: string,
    fallback: { en: string; zh: string }
  ): { en: string; zh: string } => {
    if (!settingsMap || !settingsMap.has(key)) return fallback;
    const v = settingsMap.get(key);
    if (v && typeof v === "object" && "en" in v && "zh" in v) {
      return v as { en: string; zh: string };
    }
    return fallback;
  };

  const menuPassEnabled = getBool("offers.menu_pass.enabled", true);
  const subscriptionEnabled = getBool("offers.subscription.enabled", true);
  const fallbackMenuPassPriceCents = getNumber("offers.menu_pass.price_cents", 499);
  const menuPassPriceCents = catalogMenuPass?.amountCents ?? fallbackMenuPassPriceCents;
  const menuPassCurrency =
    catalogMenuPass?.currency ?? getString("offers.menu_pass.currency", "USD");
  const menuPassDisplayName = getI18n("offers.menu_pass.display_name", {
    en: "À la Carte",
    zh: "单份菜单通行证",
  });

  const isTriggerEnabled = (id: string): boolean => {
    return getBool(`triggers.${id}.enabled`, true);
  };

  const getTriggerOffers = (id: string): string[] => {
    if (settingsMap && settingsMap.has(`triggers.${id}.offers`)) {
      const v = settingsMap.get(`triggers.${id}.offers`);
      if (Array.isArray(v)) return v as string[];
    }
    return DEFAULT_OFFERS[id] || ["subscription"];
  };

  const getTriggerCopy = (id: string, lang: "en" | "zh"): TriggerCopy => {
    const defaultCopy = DEFAULT_TRIGGER_COPY[id] || {
      title: { en: "Upgrade Your Experience", zh: "升级您的体验" },
      description: {
        en: "Unlock premium culinary features and unlimited recipes.",
        zh: "解锁高级烹饪功能与完整食谱。",
      },
      cta: { en: "Upgrade Now", zh: "立即升级" },
    };

    const titleObj = getI18n(`copy.trigger.${id}.title`, defaultCopy.title);
    const descObj = getI18n(`copy.trigger.${id}.description`, defaultCopy.description);
    const ctaObj = getI18n(`copy.trigger.${id}.cta`, defaultCopy.cta);

    return applyPlanCopy(
      {
        title: titleObj[lang] || titleObj.en,
        description: descObj[lang] || descObj.en,
        cta: ctaObj[lang] || ctaObj.en,
      },
      lang
    );
  };

  return {
    menuPassEnabled,
    subscriptionEnabled,
    menuPassPriceCents,
    menuPassCurrency,
    menuPassDisplayName,
    isTriggerEnabled,
    getTriggerOffers,
    getTriggerCopy,
    loading,
  };
}
