import { useState, useEffect } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Share2, Link2, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { GeneratedMenu, MenuInput, CURRENCIES } from "@/types/menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { PUBLIC_BASE_URL_KEY, sharedMenuUrl } from "../../supabase/functions/_shared/public-site";

let cachedPublicBaseUrl: string | null = null;

interface ShareMenuPopoverProps {
  menu: GeneratedMenu;
  input: MenuInput;
  menuId?: string;
}

export function ShareMenuPopover({ menu, input, menuId }: ShareMenuPopoverProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [copyingLink, setCopyingLink] = useState(false);
  const [copyingSummary, setCopyingSummary] = useState(false);

  // Pre-fetch public base URL in background so copy link has 0-wait config
  useEffect(() => {
    if (cachedPublicBaseUrl === null) {
      void Promise.resolve(
        supabase
          .from("app_settings")
          .select("value")
          .eq("key", PUBLIC_BASE_URL_KEY)
          .eq("is_public", true)
          .maybeSingle()
      )
        .then(({ data }) => {
          if (data?.value && typeof data.value === "string") {
            cachedPublicBaseUrl = data.value;
          }
        })
        .catch(() => null);
    }
  }, []);

  const currency = CURRENCIES.find((c) => c.code === input.currency);
  const symbol = currency?.symbol || "$";

  const handleCopyLink = async () => {
    const t0 = performance.now();
    setCopyingLink(true);
    try {
      if (!menuId) throw new Error("Menu required");

      const generateLinkText = async (): Promise<string> => {
        const settingPromise =
          cachedPublicBaseUrl !== null
            ? Promise.resolve({ data: { value: cachedPublicBaseUrl }, error: null })
            : supabase
                .from("app_settings")
                .select("value")
                .eq("key", PUBLIC_BASE_URL_KEY)
                .eq("is_public", true)
                .maybeSingle();

        const [rpcResult, settingResult] = await Promise.all([
          supabase.rpc("set_menu_shared", { p_menu: menuId }),
          settingPromise,
        ]);

        if (rpcResult.error) throw rpcResult.error;
        if (settingResult.data?.value && typeof settingResult.data.value === "string") {
          cachedPublicBaseUrl = settingResult.data.value;
        }

        const menuUrl = sharedMenuUrl(
          cachedPublicBaseUrl || settingResult.data?.value,
          window.location.origin,
          menuId
        );

        return `${menu.carteBlanche.phrase} \u2022 ${new Date(input.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
${menuUrl}`;
      };

      // Execute clipboard write inside user gesture using ClipboardItem with Promise, fallback to writeText
      if (
        typeof ClipboardItem !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function"
      ) {
        const textBlobPromise = generateLinkText().then(
          (text) => new Blob([text], { type: "text/plain" })
        );
        const item = new ClipboardItem({ "text/plain": textBlobPromise });
        await navigator.clipboard.write([item]);
      } else {
        const linkText = await generateLinkText();
        await navigator.clipboard.writeText(linkText);
      }

      console.log(
        `[SHARE-MENU-LINK v=phase8-polish-v2] latency_ms: ${(performance.now() - t0).toFixed(1)}`,
        { menuId }
      );
      toast.success(t.messages.linkCopied);
      setOpen(false);
    } catch {
      toast.error(t.messages.failedToCopyLink);
    } finally {
      setCopyingLink(false);
    }
  };

  const handleCopySummary = async () => {
    setCopyingSummary(true);
    try {
      const summary = generateMenuSummary(menu, input, symbol, t);
      await navigator.clipboard.writeText(summary);
      toast.success(t.messages.summaryCopied);
      setOpen(false);
    } catch {
      toast.error(t.messages.failedToCopySummary);
    } finally {
      setCopyingSummary(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="lg"
              className="w-full gap-2"
              aria-label={t.shareMenu.shareMenu}
            >
              <Share2 className="w-4 h-4" />
              {t.shareMenu.shareMenu}
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p>{t.shareMenu.shareMenu}</p>
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        className="w-72 max-w-[calc(100vw-2rem)] p-3"
        align="end"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <p className="text-sm text-muted-foreground mb-3">{t.shareMenu.previewDisclosure}</p>
        <div className="space-y-0.5">
          <Button
            variant="ghost"
            onClick={handleCopyLink}
            disabled={copyingLink}
            className="w-full flex items-center justify-start gap-3 px-2 py-1.5 text-sm font-normal text-charcoal rounded-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground disabled:opacity-50 disabled:pointer-events-none outline-none"
          >
            {copyingLink ? (
              <Loader2 className="w-4 h-4 animate-spin text-charcoal" />
            ) : (
              <Link2 className="w-4 h-4 text-charcoal" />
            )}
            {t.shareMenu.copyMenuLink}
          </Button>
          <Button
            variant="ghost"
            onClick={handleCopySummary}
            disabled={copyingSummary}
            className="w-full flex items-center justify-start gap-3 px-2 py-1.5 text-sm font-normal text-charcoal rounded-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground disabled:opacity-50 disabled:pointer-events-none outline-none"
          >
            {copyingSummary ? (
              <Loader2 className="w-4 h-4 animate-spin text-charcoal" />
            ) : (
              <FileText className="w-4 h-4 text-charcoal" />
            )}
            {t.shareMenu.copyMenuSummary}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function generateMenuSummary(
  menu: GeneratedMenu,
  input: MenuInput,
  symbol: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any
): string {
  const isChinese = input.language === "cn";
  const dateStr = new Date(input.date).toLocaleDateString(isChinese ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  // Use Chinese dish names when menu language is set to Chinese
  const dishes = menu.dishes
    .map((dish) => {
      const dishName = isChinese && dish.nameCn ? dish.nameCn : dish.name;
      return `\u2022 ${dishName}`;
    })
    .join("\n");

  // Use Chinese phrase if available when in Chinese mode
  const titlePhrase =
    isChinese && menu.carteBlanche.phraseCn ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase;

  return `${titlePhrase}

${menu.manifesto.join("\n")}

${t.shareMenu.diners}: ${input.persons} | ${t.shareMenu.date}: ${dateStr} | ${t.shareMenu.budget}: ${symbol}${input.budget}

${t.shareMenu.dishes}:
${dishes}

${t.menuOutput.footerGenerated}`;
}
