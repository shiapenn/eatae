import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Share2, Link2, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { GeneratedMenu, MenuInput, CURRENCIES } from "@/types/menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";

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

  const currency = CURRENCIES.find((c) => c.code === input.currency);
  const symbol = currency?.symbol || "$";

  const handleCopyLink = async () => {
    setCopyingLink(true);
    try {
      if (!menuId) throw new Error("Menu required");
      const { error } = await supabase.rpc("set_menu_shared", { p_menu: menuId });
      if (error) throw error;
      // Share on the app's own domain. The `menu-og` edge function renders real
      // OG tags for this menu, but the functions gateway forces
      // `Content-Type: text/plain` + `nosniff`, so preview bots will not parse
      // it — a branded, working link beats an unbranded, unparsed one.
      // Accurate per-menu previews need SSR on the app domain.
      const menuUrl = menuId ? `${window.location.origin}/menu/${menuId}` : window.location.href;

      const linkText = `${menu.carteBlanche.phrase} \u2022 ${new Date(input.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
${menuUrl}`;

      await navigator.clipboard.writeText(linkText);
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
              className="gap-2"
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
      <PopoverContent className="w-72 max-w-[calc(100vw-2rem)] p-3" align="end">
        <p className="text-sm text-muted-foreground mb-3">{t.shareMenu.previewDisclosure}</p>
        <div className="space-y-0.5">
          <Button
            variant="ghost"
            onClick={handleCopyLink}
            disabled={copyingLink}
            className="w-full flex items-center gap-3 px-2 py-1.5 text-sm text-charcoal rounded-sm transition-colors focus:bg-accent focus:text-accent-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50 disabled:pointer-events-none outline-none"
          >
            {copyingLink ? (
              <Loader2 className="w-4 h-4 animate-spin text-gold" />
            ) : (
              <Link2 className="w-4 h-4 text-gold" />
            )}
            {t.shareMenu.copyMenuLink}
          </Button>
          <Button
            variant="ghost"
            onClick={handleCopySummary}
            disabled={copyingSummary}
            className="w-full flex items-center gap-3 px-2 py-1.5 text-sm text-charcoal rounded-sm transition-colors focus:bg-accent focus:text-accent-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-50 disabled:pointer-events-none outline-none"
          >
            {copyingSummary ? (
              <Loader2 className="w-4 h-4 animate-spin text-gold" />
            ) : (
              <FileText className="w-4 h-4 text-gold" />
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
