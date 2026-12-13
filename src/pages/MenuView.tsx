/**
 * MenuView Page
 *
 * ## Modification Guide
 * - **Design Tweak**: Update tokens in index.css or tailwind.config.ts
 * - **Logic Swap**: Modify the useMenuData hook for different data sources
 * - **Data Source**: menu-content endpoint, server resolver and overview projection
 *
 * This page displays a shared menu accessible via permanent URL.
 * Anonymous access is read-only; Save signs in then clones.
 */

import { useContext, useEffect, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { formatDate } from "@/lib/localeFormat";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { supabase } from "@/integrations/supabase/client";
import { GeneratedMenu, MenuInput } from "@/types/menu";
import { MenuOutput } from "@/components/MenuOutput";
import { AppHeader } from "@/components/AppHeader";
import { AuthModal } from "@/components/AuthModal";
import { LegalFooter } from "@/components/legal";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { Loader2, BadgeCheck, Clock, Globe, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { readServiceFailure, type ServiceFailure } from "@/lib/serviceErrors";
import { billingErrorMessage } from "@/lib/billingError";
import { quietPageRead, PRIMARY_PAGE_TIMEOUT_MS, PRIMARY_ATTEMPT_TIMEOUT_MS } from "@/lib/pageData";
import { PageFailure } from "@/components/PageDataBoundary";
import { MenuDetailSkeleton } from "@/components/skeletons/LayoutSkeletons";
import { MENU_VIEW } from "@/components/layout/pageLayouts";
import { Notification } from "@/components/ui/alert";
import { EmptyState } from "@/components/EmptyState";
import { usePageDataGate } from "@/hooks/usePageDataGate";
import { menuLibraryKey } from "@/hooks/useMenuLibrary";
import { MenuSharingProvider } from "@/components/ShareMenuPopover";

type MenuStatus = "saved";

interface SavedMenuRecord {
  id: string;
  menu_data: GeneratedMenu;
  input_data: MenuInput;
  currency: string;
  diners: number;
  language: MenuInput["language"];
  is_shared: boolean;
  status: MenuStatus;
  carte_blanche_phrase: string;
  location: string;
  dining_date: string;
  is_owner: boolean;
}

export default function MenuView() {
  const { menuId } = useParams<{ menuId: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { t, language } = useLanguage();
  const queryClient = useContext(QueryClientContext);

  const [error, setError] = useState<"not_found" | "unavailable" | null>(null);
  const [failure, setFailure] = useState<ServiceFailure | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [menuRecord, setMenuRecord] = useState<SavedMenuRecord | null>(null);
  // Pending is derived from the request identity, so a retry/refresh is pending in the very
  // render that changes the identity; the gate can never open on a stale settled state.
  const requestKey = `menu:${menuId}:${user?.id}:${retryCount}`;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const menuPending = settledKey !== requestKey;
  // The menu read is the page's primary content: it gets the primary budget, not the
  // three-second secondary deadline (cold function start + auth + reads can exceed 3s).
  const gate = usePageDataGate(
    requestKey,
    [{ id: "menu", pending: menuPending, primary: true, source: "page" }],
    authLoading
  );
  const [menuContent, setMenuContent] = useState<{
    mode: "none" | "teaser" | "full";
    dishes: Array<{ dish_index: number; recipe: unknown }>;
  } | null>(null);
  const [purchased, setPurchased] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"signin" | "signup">("signup");
  const [searchParams] = useSearchParams();
  const purchaseParam = searchParams.get("purchase");
  const sessionId = searchParams.get("session_id");
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(Boolean(purchaseParam === "pending"));
  const [purchaseStatus, setPurchaseStatus] = useState<"verifying" | "success" | "pending">(
    "verifying"
  );

  // Reconcile Stripe purchase return (?purchase=pending)
  useEffect(() => {
    if (authLoading || !user || !menuId || purchaseParam !== "pending") return;

    setPurchaseModalOpen(true);
    setPurchaseStatus("verifying");

    let active = true;
    let pollCount = 0;
    const maxPolls = 6;

    const reconcile = async () => {
      try {
        const rawPaymentId = searchParams.get("payment_id");
        const paymentId =
          rawPaymentId &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawPaymentId)
            ? rawPaymentId
            : null;
        const { data, error: verifyError } = await supabase.functions.invoke("get-payment-status", {
          body: {
            payment_id: paymentId ?? undefined,
            session_id: sessionId ?? undefined,
          },
        });

        if (!active) return;
        if (verifyError || data?.error) {
          toast.error(
            await billingErrorMessage(
              verifyError,
              data,
              t.billing.errors,
              t.checkoutReturn.reference
            )
          );
          setPurchaseStatus("pending");
          return;
        }

        if (data?.unlocked || data?.status === "paid" || data?.menuUnlocked) {
          setPurchaseStatus("success");
          setPurchased(true);
          toast.success(
            t.menuOutput?.purchaseSuccess || "Menu Pass activated! Full recipes unlocked."
          );
          setRetryCount((c) => c + 1);
          return;
        }

        pollCount++;
        if (pollCount < maxPolls && active) {
          setTimeout(reconcile, 1500);
        } else if (active) {
          setPurchaseStatus("pending");
          setRetryCount((c) => c + 1);
        }
      } catch (err) {
        if (!active) return;
        toast.error(
          await billingErrorMessage(err, null, t.billing.errors, t.checkoutReturn.reference)
        );
        setPurchaseStatus("pending");
      }
    };

    void reconcile();

    return () => {
      active = false;
    };
  }, [authLoading, user, menuId, purchaseParam, sessionId, t]);

  // Fetch menu data
  useEffect(() => {
    if (authLoading) return;
    if (!menuId) {
      setError("not_found");
      setSettledKey(requestKey);
      return;
    }

    let cancelled = false;
    const fetchMenu = async () => {
      setError(null);
      setFailure(null);
      setMenuRecord(null);
      try {
        // Fresh server authorization; no client recipe-table access.
        const { data, error: fetchError } = await quietPageRead(
          async () => {
            const result = await supabase.functions.invoke("menu-content", {
              body: { menuId },
            });
            if (result.error) throw result.error;
            return result;
          },
          PRIMARY_PAGE_TIMEOUT_MS,
          PRIMARY_ATTEMPT_TIMEOUT_MS
        );

        if (cancelled) return;
        if (fetchError || !data?.menu) {
          const result = await readServiceFailure(fetchError, data);
          if (cancelled) return;
          const isNotFound = result.kind === "not_found";
          setFailure(isNotFound ? null : result);
          setError(isNotFound ? "not_found" : "unavailable");
          // Reference only: never log tokens or menu content.
          console.error("Menu load failed", {
            status: result.status,
            code: result.code,
            kind: result.kind,
            transport: result.transport,
            reference: isNotFound ? null : result.reference,
          });
          return;
        }

        setMenuRecord(data.menu as SavedMenuRecord);
        setMenuContent(data.content ?? null);
        setPurchased(data.access?.reason === "paid_menu");
      } catch (err) {
        const result = await readServiceFailure(err);
        const isNotFound = result.kind === "not_found";
        // Structured metadata only: never log tokens or menu content.
        console.error("Menu load failed", {
          status: result.status,
          code: result.code,
          kind: result.kind,
          transport: result.transport,
          reference: isNotFound ? null : result.reference,
        });
        if (!cancelled) {
          setFailure(isNotFound ? null : result);
          setError(isNotFound ? "not_found" : "unavailable");
        }
      } finally {
        if (!cancelled) setSettledKey(requestKey);
      }
    };

    fetchMenu();
    return () => {
      cancelled = true;
    };
  }, [menuId, authLoading, requestKey]);

  const openAuthModal = (mode: "signin" | "signup") => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  const handleCreateNew = () => {
    navigate("/", { state: { startInput: true } });
  };

  // Check if current user owns this menu
  const isOwner = menuRecord?.is_owner ?? false;

  const handleSharedChange = (nextShared: boolean) => {
    setMenuRecord((prev) => (prev ? { ...prev, is_shared: nextShared } : prev));
    if (user?.id && queryClient) {
      void queryClient.invalidateQueries({ queryKey: menuLibraryKey(user.id) });
    }
  };

  // OG meta data
  const ogTitle = menuRecord?.carte_blanche_phrase || "Shared Menu";
  const ogDescription = menuRecord
    ? `${t.shareMenu.date}: ${formatDate(menuRecord.dining_date, language)} • ${menuRecord.location}`
    : "A personalized menu crafted by AI";

  if (gate.pending) {
    return (
      <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
        <AppHeader
          user={user}
          onSignIn={() => openAuthModal("signin")}
          onSignUp={() => openAuthModal("signup")}
          onCreateNew={handleCreateNew}
          showCreateButton={false}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal("signup")}
        />
        <div className={MENU_VIEW.page}>
          <MenuDetailSkeleton />
        </div>
        <LegalFooter />
      </main>
    );
  }

  if (error || !menuRecord || gate.unavailable("menu")) {
    return (
      <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col">
        <Seo
          meta={{
            ...ROUTE_SEO.sharedMenu,
            title: t.menuView?.notFound
              ? `${t.menuView.notFound} | Eatae`
              : `${t.menuView.notFound} | Eatae`,
          }}
        />
        <AppHeader
          user={user}
          onSignIn={() => openAuthModal("signin")}
          onSignUp={() => openAuthModal("signup")}
          onCreateNew={handleCreateNew}
          showCreateButton={false}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal("signup")}
        />
        <div className="flex-1 flex items-center justify-center pt-16">
          <div className="w-full max-w-4xl px-4 sm:px-6">
            {error === "unavailable" || gate.unavailable("menu") ? (
              <PageFailure
                reference={failure?.reference}
                onRetry={() => setRetryCount((count) => count + 1)}
              />
            ) : (
              <EmptyState
                align="center"
                title={<h1>{t.menuView.notFound}</h1>}
                action={
                  <Button
                    variant="hero"
                    size="lg"
                    onClick={() => navigate("/", { state: { startInput: true } })}
                  >
                    {t.menuView.createNew}
                  </Button>
                }
              >
                {t.menuView.notFoundDescription}
              </EmptyState>
            )}
          </div>
        </div>
        <LegalFooter />
        <AuthModal
          open={showAuthModal}
          onOpenChange={setShowAuthModal}
          defaultMode={authModalMode}
        />
      </main>
    );
  }

  return (
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col transition-colors duration-slow">
      {/* noindex: shared menus are access-by-link personal documents. Link-preview
          bots get real og:* tags from the `menu-og` edge function instead. */}
      <Seo
        meta={{
          ...ROUTE_SEO.sharedMenu,
          title: `${ogTitle} | Eatae`,
          description: ogDescription,
        }}
        path={menuId ? `/menu/${menuId}` : undefined}
      />

      <AppHeader
        user={user}
        onSignIn={() => openAuthModal("signin")}
        onSignUp={() => openAuthModal("signup")}
        onCreateNew={handleCreateNew}
        showCreateButton={true}
        showAuthButtons={true}
        onMenuClick={() => openAuthModal("signup")}
      />

      <div className={MENU_VIEW.page}>
        {isOwner && (
          <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 pt-4 flex justify-center">
            <span
              data-testid="menu-view-sharing-badge"
              data-sharing-state={menuRecord.is_shared ? "shared" : "private"}
              className={
                menuRecord.is_shared
                  ? "inline-flex items-center gap-1.5 text-xs font-medium text-charcoal bg-secondary border border-border px-2.5 py-1 rounded-full"
                  : "inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground bg-muted border border-border px-2.5 py-1 rounded-full"
              }
            >
              {menuRecord.is_shared ? (
                <Globe className="w-3.5 h-3.5 text-charcoal" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
              )}
              {menuRecord.is_shared ? t.shareMenu.statusShared : t.shareMenu.statusPrivate}
            </span>
          </div>
        )}
        <MenuSharingProvider
          isShared={Boolean(menuRecord.is_shared)}
          onSharedChange={handleSharedChange}
          isOwner={isOwner}
        >
          <MenuOutput
            menu={menuRecord.menu_data}
            input={
              menuRecord.input_data ?? {
                location: menuRecord.location,
                date: menuRecord.dining_date,
                persons: menuRecord.diners,
                currency: menuRecord.currency,
                language: menuRecord.language,
                budget: 0,
                devices: [],
                specialIngredient: "",
              }
            }
            user={user}
            menuId={menuId}
            purchased={purchased}
            isOwner={isOwner}
            initialContent={menuContent ?? undefined}
          />
        </MenuSharingProvider>
      </div>

      <LegalFooter />

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />

      {/* Purchase Confirmation / Full Recipes Unlocked Dialog */}
      <Dialog
        open={purchaseModalOpen}
        onOpenChange={(open) => {
          setPurchaseModalOpen(open);
          if (!open && purchaseParam) {
            navigate(`/menu/${menuId}`, { replace: true });
          }
        }}
      >
        <DialogContent className="max-w-md p-6 text-center">
          {purchaseStatus === "verifying" && (
            <div className="py-6 flex flex-col items-center gap-4">
              <Loader2 className="w-10 h-10 animate-spin text-gold" />
              <DialogTitle className="text-xl font-serif text-charcoal">
                {language === "zh" ? "正在确认您的菜单通行证..." : "Confirming Your Menu Pass..."}
              </DialogTitle>
              <DialogDescription className="text-sm text-stone max-w-xs">
                {language === "zh"
                  ? "正在确认支付状态，激活此菜单的永久完整食谱与 PDF 导出权限。"
                  : "Confirming your payment to activate permanent access to full recipes and high-res vector PDF export."}
              </DialogDescription>
            </div>
          )}

          {purchaseStatus === "success" && (
            <div className="py-4 flex flex-col items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-gold/10 border border-gold/30 flex items-center justify-center text-gold">
                <BadgeCheck className="w-8 h-8 text-gold" />
              </div>
              <DialogTitle className="text-2xl font-serif text-charcoal">
                {language === "zh" ? "完整食谱已解锁！" : "Full Recipes Unlocked!"}
              </DialogTitle>
              <DialogDescription className="text-sm text-stone max-w-xs leading-relaxed">
                {language === "zh"
                  ? "您的永久菜单通行证已生效。此菜单的所有详细制作步骤与矢量 PDF 导出均已永久可用。"
                  : "Your permanent Menu Pass is active. You now have unlimited access to full recipes and high-res vector PDF export for this menu."}
              </DialogDescription>
              <Notification variant="success">
                <p>{t.menuPassOffer.benefitRecipes}</p>
                <p>{t.menuPassOffer.benefitPdf}</p>
                <p>{t.menuPassOffer.benefitPermanent}</p>
              </Notification>
              <div className="flex flex-col w-full gap-2 mt-2">
                <Button
                  variant="hero"
                  className="w-full"
                  onClick={() => {
                    setPurchaseModalOpen(false);
                    navigate(`/menu/${menuId}`, { replace: true });
                    window.scrollTo({ top: 380, behavior: "smooth" });
                  }}
                >
                  {language === "zh" ? "查看完整食谱" : "View full recipes"}
                </Button>
              </div>
            </div>
          )}

          {purchaseStatus === "pending" && (
            <div className="py-4 flex flex-col items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-stone/10 flex items-center justify-center text-stone">
                <Clock className="w-6 h-6 text-stone" />
              </div>
              <DialogTitle className="text-xl font-serif text-charcoal">
                {language === "zh" ? "支付确认中" : "Payment Processing"}
              </DialogTitle>
              <DialogDescription className="text-sm text-stone max-w-xs">
                {language === "zh"
                  ? "支付正在处理中。确认完成后，食谱与 PDF 导出将自动解锁。"
                  : "Your payment was received and is being confirmed. Recipes will unlock automatically once confirmed."}
              </DialogDescription>
              <Button
                variant="outline"
                className="w-full mt-2"
                onClick={() => {
                  setPurchaseModalOpen(false);
                  navigate(`/menu/${menuId}`, { replace: true });
                }}
              >
                {language === "zh" ? "我知道了" : "Got it"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
