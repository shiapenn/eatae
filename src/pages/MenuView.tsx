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

import { useEffect, useState } from "react";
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
import { Loader2, BadgeCheck, Check, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { readServiceFailure, type ServiceFailure } from "@/lib/serviceErrors";
import { billingErrorMessage } from "@/lib/billingError";
import { boundedPageRead } from "@/lib/pageData";
import { PageSkeleton } from "@/components/PageDataBoundary";
import { usePageDataGate } from "@/hooks/usePageDataGate";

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

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"not_found" | "unavailable" | null>(null);
  const [failure, setFailure] = useState<ServiceFailure | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [menuRecord, setMenuRecord] = useState<SavedMenuRecord | null>(null);
  const gate = usePageDataGate(
    `menu:${menuId}:${user?.id}:${retryCount}`,
    [{ id: "menu", pending: loading }],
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
        const { data, error: verifyError } = await supabase.functions.invoke(
          "verify-menu-purchase",
          {
            body: { sessionId, session_id: sessionId, menuId, menu_id: menuId },
          }
        );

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
      setLoading(false);
      return;
    }

    let cancelled = false;
    const fetchMenu = async () => {
      setLoading(true);
      setError(null);
      setFailure(null);
      setMenuRecord(null);
      try {
        // Fresh server authorization; no client recipe-table access.
        const { data, error: fetchError } = await boundedPageRead(() =>
          supabase.functions.invoke("menu-content", {
            body: { menuId },
          })
        );

        if (cancelled) return;
        if (fetchError || !data?.menu) {
          const result = await readServiceFailure(fetchError, data);
          if (cancelled) return;
          setFailure(result);
          setError(result.kind === "not_found" ? "not_found" : "unavailable");
          // Reference only: never log tokens or menu content.
          console.error("Menu load failed", {
            status: result.status,
            code: result.code,
            reference: result.reference,
          });
          return;
        }

        setMenuRecord(data.menu as SavedMenuRecord);
        setMenuContent(data.content ?? null);
        setPurchased(data.access?.reason === "paid_menu");
      } catch (err) {
        const result = await readServiceFailure(err);
        console.error("Menu load failed", { reference: result.reference });
        if (!cancelled) {
          setFailure(result);
          setError("unavailable");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchMenu();
    return () => {
      cancelled = true;
    };
  }, [menuId, user?.id, authLoading, retryCount]);

  const openAuthModal = (mode: "signin" | "signup") => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  const handleCreateNew = () => {
    navigate("/", { state: { startInput: true } });
  };

  // Check if current user owns this menu
  const isOwner = menuRecord?.is_owner ?? false;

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
        <div className="flex-1 pt-28 pb-12 px-4 sm:px-6 max-w-4xl w-full mx-auto">
          <PageSkeleton layout="menu" />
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
              : "Menu Not Found | Eatae",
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
          <div className="flex flex-col items-center gap-6 text-center px-4">
            <h1 className="text-2xl font-serif text-charcoal">
              {error === "unavailable" || gate.unavailable("menu")
                ? t.menuView.unavailable
                : t.menuView.notFound}
            </h1>
            <p className="text-stone max-w-md">
              {gate.unavailable("menu")
                ? t.billing.errors.generic
                : error !== "unavailable"
                  ? t.menuView.notFoundDescription
                  : failure?.transport
                    ? t.menuView.connectionFailed
                    : t.menuView.unavailableDescription}
            </p>
            {error === "unavailable" && failure?.reference && (
              <p data-testid="menu-error-reference" className="text-xs text-muted-foreground">
                {t.menuView.reference.replace("{{ref}}", failure.reference)}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3">
              {error === "unavailable" || gate.unavailable("menu") ? (
                <Button
                  data-testid="retry-menu"
                  variant="outline"
                  onClick={() => setRetryCount((count) => count + 1)}
                >
                  {t.common.retry}
                </Button>
              ) : (
                <Button
                  data-testid="back-to-library"
                  variant="outline"
                  onClick={() => navigate("/menu")}
                >
                  {language === "zh" ? "返回我的菜单" : "Back to My Menus"}
                </Button>
              )}
              <Button variant="hero" onClick={() => navigate("/")}>
                {t.menuView?.createNew || "Create a New Menu"}
              </Button>
            </div>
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
    <main className="min-h-screen min-h-screen-dvh bg-transparent flex flex-col transition-colors duration-500">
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

      <div className="flex-1 flex flex-col pt-16">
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
                  ? "正在与 Stripe 确认支付状态，激活此菜单的永久完整食谱与 PDF 导出权限。"
                  : "Connecting with Stripe to activate permanent access to full recipes and high-res vector PDF export."}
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
              <div className="w-full bg-gold/5 border border-gold/15 rounded-lg p-3 my-1 text-left text-xs text-charcoal/90 space-y-2">
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-gold flex-shrink-0" />
                  <span>
                    {language === "zh"
                      ? "完整主厨技巧与制作步骤"
                      : "Complete step-by-step cooking techniques"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-gold flex-shrink-0" />
                  <span>
                    {language === "zh"
                      ? "高清矢量 A4 PDF 导出"
                      : "High-resolution vector A4 PDF export"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-gold flex-shrink-0" />
                  <span>
                    {language === "zh"
                      ? "永久所有权，无任何周期订阅费用"
                      : "Permanent lifetime access — no recurring fees"}
                  </span>
                </div>
              </div>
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
                  {language === "zh" ? "查看完整食谱" : "View Full Recipes"}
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
                  ? "Stripe 正在处理您的支付。确认完成后，食谱与 PDF 导出将自动解锁。"
                  : "Your payment was received and is being confirmed by Stripe. Recipes will unlock automatically once confirmed."}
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
