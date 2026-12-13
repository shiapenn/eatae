import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDate } from "@/lib/localeFormat";
import { Button } from "@/components/ui/button";
import { Share2, Link2, FileText, Loader2, Globe, Lock } from "lucide-react";
import { toast } from "sonner";
import { GeneratedMenu, MenuInput, CURRENCIES } from "@/types/menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { PUBLIC_BASE_URL_KEY, sharedMenuUrl } from "../../supabase/functions/_shared/public-site";

let cachedPublicBaseUrl: string | null = null;

interface MenuSharingContextValue {
  isShared: boolean;
  onSharedChange?: (shared: boolean) => void;
  isOwner?: boolean;
}

const MenuSharingContext = createContext<MenuSharingContextValue | null>(null);

export function MenuSharingProvider({
  isShared,
  onSharedChange,
  isOwner = true,
  children,
}: MenuSharingContextValue & { children: ReactNode }) {
  return (
    <MenuSharingContext.Provider value={{ isShared, onSharedChange, isOwner }}>
      {children}
    </MenuSharingContext.Provider>
  );
}

interface ShareMenuPopoverProps {
  menu: GeneratedMenu;
  input: MenuInput;
  menuId?: string;
  isShared?: boolean;
  onSharedChange?: (shared: boolean) => void;
  isOwner?: boolean;
}

function execCommandCopy(text: string): void {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = typeof document.execCommand === "function" && document.execCommand("copy");
  textarea.remove();
  if (!ok) throw new Error("clipboard_copy_failed");
}

async function copyTextFallback(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    await navigator.clipboard.writeText(text);
    return;
  }
  execCommandCopy(text);
}

export function ShareMenuPopover({
  menu,
  input,
  menuId,
  isShared: isSharedProp,
  onSharedChange: onSharedChangeProp,
  isOwner: isOwnerProp,
}: ShareMenuPopoverProps) {
  const { t } = useLanguage();
  const sharingCtx = useContext(MenuSharingContext);
  const [open, setOpen] = useState(false);
  const [copyingLink, setCopyingLink] = useState(false);
  const [stoppingShare, setStoppingShare] = useState(false);
  const [copyingSummary, setCopyingSummary] = useState(false);
  const [uncontrolledShared, setUncontrolledShared] = useState(false);

  const isControlled = isSharedProp !== undefined || sharingCtx !== null;
  const currentIsShared = isControlled
    ? Boolean(isSharedProp ?? sharingCtx?.isShared)
    : uncontrolledShared;
  const effectiveOnSharedChange = onSharedChangeProp ?? sharingCtx?.onSharedChange;
  const effectiveIsOwner = isOwnerProp ?? sharingCtx?.isOwner ?? true;

  const notifySharedChange = (next: boolean) => {
    if (!isControlled) setUncontrolledShared(next);
    effectiveOnSharedChange?.(next);
  };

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

  const formatShareLinkText = (baseUrl: string | null | undefined, id: string): string => {
    const menuUrl = sharedMenuUrl(baseUrl, window.location.origin, id);
    return `${menu.carteBlanche.phrase} \u2022 ${formatDate(input.date, input.language === "cn" ? "zh" : "en")}
${menuUrl}`;
  };

  const fetchPublicBaseUrl = async (): Promise<string | null> => {
    if (cachedPublicBaseUrl !== null) return cachedPublicBaseUrl;
    const { data } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", PUBLIC_BASE_URL_KEY)
      .eq("is_public", true)
      .maybeSingle();
    if (data?.value && typeof data.value === "string") {
      cachedPublicBaseUrl = data.value;
      return data.value;
    }
    return null;
  };

  const handleCopyLink = async () => {
    if (!menuId) {
      toast.error(t.messages.failedToCopyLink);
      return;
    }

    const supportsAsyncClipboardItem =
      typeof ClipboardItem !== "undefined" &&
      Boolean(navigator.clipboard) &&
      typeof navigator.clipboard.write === "function";

    // Already shared: copy synchronously within the user gesture with no redundant publish RPC.
    if (currentIsShared) {
      setCopyingLink(true);
      try {
        if (cachedPublicBaseUrl !== null) {
          const linkText = formatShareLinkText(cachedPublicBaseUrl, menuId);
          await copyTextFallback(linkText);
        } else if (supportsAsyncClipboardItem) {
          const textBlobPromise = fetchPublicBaseUrl().then(
            (baseUrl) => new Blob([formatShareLinkText(baseUrl, menuId)], { type: "text/plain" })
          );
          const item = new ClipboardItem({ "text/plain": textBlobPromise });
          await navigator.clipboard.write([item]);
        } else {
          const baseUrl = await fetchPublicBaseUrl();
          await copyTextFallback(formatShareLinkText(baseUrl, menuId));
        }

        toast.success(t.messages.linkCopied);
        setOpen(false);
      } catch {
        toast.error(t.messages.failedToCopyLink);
      } finally {
        setCopyingLink(false);
      }
      return;
    }

    // Private menu: requires owner permission and set_menu_shared RPC before reporting success.
    if (!effectiveIsOwner) {
      toast.error(t.messages.failedToShareMenu);
      return;
    }

    const t0 = performance.now();
    setCopyingLink(true);
    let sharedSucceeded = false;

    const shareAndBuildLinkText = async (): Promise<string> => {
      const [rpcResult, baseUrl] = await Promise.all([
        supabase.rpc("set_menu_shared", { p_menu: menuId }),
        fetchPublicBaseUrl().catch(() => null),
      ]);

      if (rpcResult.error) throw rpcResult.error;
      sharedSucceeded = true;
      return formatShareLinkText(baseUrl ?? cachedPublicBaseUrl, menuId);
    };

    try {
      // Execute clipboard write inside user gesture using ClipboardItem with Promise (Safari/iOS),
      // falling back to writeText / execCommand when ClipboardItem is unavailable.
      if (supportsAsyncClipboardItem) {
        const textBlobPromise = shareAndBuildLinkText().then(
          (text) => new Blob([text], { type: "text/plain" })
        );
        const item = new ClipboardItem({ "text/plain": textBlobPromise });
        await navigator.clipboard.write([item]);
      } else {
        const linkText = await shareAndBuildLinkText();
        await copyTextFallback(linkText);
      }

      notifySharedChange(true);
      console.log(
        `[SHARE-MENU-LINK v=wp6-reversible] latency_ms: ${(performance.now() - t0).toFixed(1)}`,
        { menuId }
      );
      toast.success(t.messages.menuSharedAndCopied);
      setOpen(false);
    } catch {
      if (sharedSucceeded) {
        // The server already marked the menu shared; reflect truth in UI and report copy failure.
        notifySharedChange(true);
        toast.error(t.messages.failedToCopyLink);
      } else {
        // RPC failed: never report copied-and-shared and keep UI Private.
        toast.error(t.messages.failedToShareMenu);
      }
    } finally {
      setCopyingLink(false);
    }
  };

  const handleStopSharing = async () => {
    if (!menuId || !effectiveIsOwner) {
      toast.error(t.messages.failedToStopSharing);
      return;
    }

    setStoppingShare(true);
    try {
      const rpcClient = supabase as unknown as {
        rpc: (
          fn: "set_menu_unshared",
          args: { p_menu: string }
        ) => Promise<{ data: boolean | null; error: unknown }>;
      };
      const { error } = await rpcClient.rpc("set_menu_unshared", { p_menu: menuId });
      if (error) throw error;

      notifySharedChange(false);
      toast.success(t.messages.sharingStopped);
      setOpen(false);
    } catch {
      toast.error(t.messages.failedToStopSharing);
    } finally {
      setStoppingShare(false);
    }
  };

  const handleCopySummary = async () => {
    setCopyingSummary(true);
    try {
      const summary = generateMenuSummary(menu, input, symbol, t);
      await copyTextFallback(summary);
      toast.success(t.messages.summaryCopied);
      setOpen(false);
    } catch {
      toast.error(t.messages.failedToCopySummary);
    } finally {
      setCopyingSummary(false);
    }
  };

  const busy = copyingLink || stoppingShare || copyingSummary;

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
        <div
          className="mb-2.5 pb-2.5 border-b border-border"
          data-testid="share-popover-status"
          data-sharing-state={currentIsShared ? "shared" : "private"}
        >
          <div className="flex items-center gap-1.5 mb-1">
            <span
              className={
                currentIsShared
                  ? "inline-flex items-center gap-1 text-xs font-medium text-charcoal bg-secondary border border-border px-2 py-0.5 rounded-full"
                  : "inline-flex items-center gap-1 text-xs font-medium text-muted-foreground bg-muted border border-border px-2 py-0.5 rounded-full"
              }
            >
              {currentIsShared ? (
                <Globe className="w-3 h-3 text-charcoal" />
              ) : (
                <Lock className="w-3 h-3 text-muted-foreground" />
              )}
              {currentIsShared ? t.shareMenu.statusShared : t.shareMenu.statusPrivate}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {currentIsShared ? t.shareMenu.statusSharedHint : t.shareMenu.statusPrivateHint}
          </p>
        </div>

        <p className="text-xs text-muted-foreground mb-2.5">{t.shareMenu.previewDisclosure}</p>

        <div className="space-y-0.5">
          <Button
            variant="ghost"
            onClick={handleCopyLink}
            disabled={busy}
            data-testid="share-copy-link-button"
            className="w-full flex items-center justify-start gap-3 px-2 py-1.5 text-sm font-normal text-charcoal rounded-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground disabled:opacity-50 disabled:pointer-events-none outline-none"
          >
            {copyingLink ? (
              <Loader2 className="w-4 h-4 animate-spin text-charcoal" />
            ) : currentIsShared ? (
              <Link2 className="w-4 h-4 text-charcoal" />
            ) : (
              <Globe className="w-4 h-4 text-charcoal" />
            )}
            {currentIsShared ? t.shareMenu.copyMenuLink : t.shareMenu.makePublicAndCopyLink}
          </Button>
          <Button
            variant="ghost"
            onClick={handleCopySummary}
            disabled={busy}
            className="w-full flex items-center justify-start gap-3 px-2 py-1.5 text-sm font-normal text-charcoal rounded-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground disabled:opacity-50 disabled:pointer-events-none outline-none"
          >
            {copyingSummary ? (
              <Loader2 className="w-4 h-4 animate-spin text-charcoal" />
            ) : (
              <FileText className="w-4 h-4 text-charcoal" />
            )}
            {t.shareMenu.copyMenuSummary}
          </Button>
          {currentIsShared && effectiveIsOwner && (
            <div className="pt-1 mt-1 border-t border-border">
              <Button
                variant="ghost"
                onClick={handleStopSharing}
                disabled={busy}
                data-testid="share-stop-sharing-button"
                className="w-full flex items-center justify-start gap-3 px-2 py-1.5 text-sm font-normal text-destructive rounded-sm transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:bg-destructive/10 focus-visible:text-destructive disabled:opacity-50 disabled:pointer-events-none outline-none"
              >
                {stoppingShare ? (
                  <Loader2 className="w-4 h-4 animate-spin text-destructive" />
                ) : (
                  <Lock className="w-4 h-4 text-destructive" />
                )}
                {stoppingShare ? t.shareMenu.stoppingSharing : t.shareMenu.stopSharing}
              </Button>
            </div>
          )}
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
  const dateStr = formatDate(input.date, isChinese ? "zh" : "en") ?? "";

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
