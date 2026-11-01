// Checkout Return Page
// Reconciles Stripe Checkout session completion and guides the user.

import { useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { AppHeader } from "@/components/AppHeader";
import { LegalFooter } from "@/components/legal";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { readServiceFailure, clientReference } from "@/lib/serviceErrors";
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Loader2,
  ArrowRight,
  RefreshCw,
  HelpCircle,
  Sparkles,
} from "lucide-react";

type ReturnStatus = "confirming" | "unlocked" | "processing" | "failed";
/** Purchase type as reported by the server from the checkout (Stripe mode / purchase record). */
export type PurchaseType = "menu_pass" | "subscription";

/** Second success button: Menu Pass -> Purchased Menus; subscription -> Billing. */
export function successSecondaryTarget(type: PurchaseType | null): {
  route: string;
  labelKey: "purchasedMenus" | "billingPurchases";
} {
  return type === "menu_pass"
    ? { route: "/account/purchased-menus", labelKey: "purchasedMenus" }
    : { route: "/account/billing", labelKey: "billingPurchases" };
}

function readPurchaseType(data: { purchaseType?: unknown; purchaseId?: unknown } | null) {
  if (data?.purchaseType === "menu_pass" || data?.purchaseType === "subscription")
    return data.purchaseType;
  // Older verifier responses: a purchase record is always a one-time Menu Pass.
  return typeof data?.purchaseId === "string" ? "menu_pass" : null;
}

export default function CheckoutReturn() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { language, t } = useLanguage();
  const isZh = language === "zh";
  const copy = t.checkoutReturn;

  const sessionId = searchParams.get("session_id");
  const menuId = searchParams.get("menu_id");

  const [status, setStatus] = useState<ReturnStatus>("confirming");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const [pollAttempt, setPollAttempt] = useState(0);
  const [purchaseType, setPurchaseType] = useState<PurchaseType | null>(null);

  const activeRef = useRef(true);

  const verifyPayment = useCallback(
    async (isManualRetry = false) => {
      if (!sessionId && !menuId) {
        setStatus("failed");
        setReferenceId(clientReference());
        setErrorMessage(
          isZh
            ? "缺少支付会话或菜单标识，无法验证支付。"
            : "Missing session or menu identifier to verify payment."
        );
        return;
      }

      if (isManualRetry) {
        setStatus("confirming");
        setErrorMessage(null);
        setReferenceId(null);
        setPollAttempt(0);
      }

      const maxAttempts = 15; // 15 attempts * 2s = 30 seconds
      let attempt = 0;

      const runPoll = async () => {
        if (!activeRef.current) return;
        attempt++;
        setPollAttempt(attempt);

        try {
          const { data, error } = await supabase.functions.invoke("verify-menu-purchase", {
            body: {
              sessionId,
              session_id: sessionId,
              menuId,
              menu_id: menuId,
            },
          });

          if (!activeRef.current) return;

          // Network or server error (404, 5xx, gateway error)
          if (error) {
            const failure = await readServiceFailure(error, data);
            console.error("[CHECKOUT-RETURN] Verification error:", {
              status: failure.status,
              code: failure.code,
              reference: failure.reference,
              error,
            });
            setStatus("failed");
            setReferenceId(failure.reference);
            setErrorMessage(
              isZh
                ? "无法验证您的支付，请重试。"
                : "We couldn't confirm your payment, please retry."
            );
            return;
          }

          if (data?.unlocked || data?.status === "paid") {
            setPurchaseType(readPurchaseType(data));
            setStatus("unlocked");
            return;
          }

          // Payment still unpaid/pending according to Stripe
          if (attempt < maxAttempts) {
            setTimeout(runPoll, 2000);
          } else {
            // Reached 30s timeout without Stripe confirming payment
            setStatus("processing");
          }
        } catch (err) {
          if (!activeRef.current) return;
          const failure = await readServiceFailure(err);
          console.error("[CHECKOUT-RETURN] Network or invoke exception:", {
            status: failure.status,
            code: failure.code,
            reference: failure.reference,
            err,
          });
          // Requirement D.4: A 404/5xx/network error must show "We couldn't confirm your payment, retry", never "processing".
          setStatus("failed");
          setReferenceId(failure.reference);
          setErrorMessage(
            isZh
              ? "无法连接至验证服务，请重试。"
              : "We couldn't confirm your payment, please retry."
          );
        }
      };

      void runPoll();
    },
    [sessionId, menuId, isZh]
  );

  useEffect(() => {
    activeRef.current = true;
    if (authLoading) return;

    if (!user) {
      // If user is not signed in, they will need to sign in to access their purchased menu
      setStatus("confirming");
      return;
    }

    void verifyPayment();

    return () => {
      activeRef.current = false;
    };
  }, [authLoading, user, verifyPayment]);

  return (
    <div className="min-h-screen flex flex-col bg-cream/40">
      <AppHeader user={user} />

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 md:p-8">
        <Card className="w-full max-w-lg border-stone/20 bg-white/90 backdrop-blur-sm shadow-md">
          <CardContent className="pt-8 pb-8 px-6 text-center">
            {/* 1. CONFIRMING STATE */}
            {status === "confirming" && (
              <div className="flex flex-col items-center gap-4 py-4">
                <div className="w-14 h-14 rounded-full bg-gold/10 flex items-center justify-center text-gold animate-pulse">
                  <Loader2 className="w-7 h-7 animate-spin" />
                </div>
                <h1 className="text-2xl font-serif text-charcoal font-medium">
                  {isZh ? "正在确认您的支付…" : "Confirming your payment…"}
                </h1>
                <p className="text-sm text-stone max-w-sm">
                  {isZh
                    ? "我们正在与 Stripe 验证您的订单状态，这通常需要几秒钟。"
                    : "We are verifying your order with Stripe. This usually takes just a few seconds."}
                </p>
                {pollAttempt > 3 && (
                  <p className="text-xs text-stone/70">
                    {isZh
                      ? `正在同步状态（${pollAttempt * 2}秒）…`
                      : `Synchronizing status (${pollAttempt * 2}s)…`}
                  </p>
                )}
              </div>
            )}

            {/* 2. UNLOCKED (SUCCESS) STATE */}
            {status === "unlocked" && (
              <div className="flex flex-col items-center gap-4 py-2">
                <div className="w-14 h-14 rounded-full bg-success/10 flex items-center justify-center text-success">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  {purchaseType !== "subscription" && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-gold/15 text-gold border border-gold/30 mb-2">
                      <Sparkles className="w-3.5 h-3.5" />
                      {isZh ? "Menu Pass 永久解锁" : "Lifetime Menu Pass Active"}
                    </span>
                  )}
                  <h1 className="text-2xl font-serif text-charcoal font-semibold">
                    {isZh ? "全套食谱已解锁！" : "Full Recipes Unlocked!"}
                  </h1>
                </div>

                <p className="text-sm text-stone max-w-md">
                  {purchaseType === "subscription"
                    ? copy.subscriptionConfirmed
                    : isZh
                      ? "支付已确认。您现在拥有该菜单的完整烹饪步骤、主厨技法以及高清矢量 A4 PDF 导出权限。"
                      : "Payment confirmed. You now have permanent lifetime access to full cooking recipes, chef plating notes, and clean vector PDF exports."}
                </p>

                <div className="w-full flex flex-col sm:flex-row gap-3 mt-4">
                  {menuId ? (
                    <Button
                      variant="hero"
                      className="flex-1 gap-2"
                      onClick={() => navigate(`/menu/${menuId}`)}
                    >
                      {copy.viewFullMenu}
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  ) : (
                    <Button
                      variant="hero"
                      className="flex-1"
                      onClick={() => navigate("/account/billing")}
                    >
                      {isZh ? "查看我的购买" : "View My Purchases"}
                    </Button>
                  )}
                  <Button variant="outline" className="flex-1" asChild>
                    <Link to={successSecondaryTarget(purchaseType).route}>
                      {copy[successSecondaryTarget(purchaseType).labelKey]}
                    </Link>
                  </Button>
                </div>
              </div>
            )}

            {/* 3. STILL PROCESSING STATE */}
            {status === "processing" && (
              <div className="flex flex-col items-center gap-4 py-2">
                <div className="w-14 h-14 rounded-full bg-warning/10 flex items-center justify-center text-warning">
                  <Clock className="w-8 h-8" />
                </div>
                <h1 className="text-2xl font-serif text-charcoal font-medium">
                  {isZh ? "支付处理中" : "Payment Still Processing"}
                </h1>
                <p className="text-sm text-stone max-w-sm">
                  {isZh
                    ? "Stripe 仍在处理这笔支付。如果您已经完成了付款，通常会在 1 分钟内完成确认。"
                    : "Stripe is still processing this payment. If you already completed payment, it can take up to a minute to finalize."}
                </p>

                <div className="w-full flex flex-col gap-2 mt-4">
                  <Button
                    variant="hero"
                    className="w-full gap-2"
                    onClick={() => verifyPayment(true)}
                  >
                    <RefreshCw className="w-4 h-4" />
                    {isZh ? "再次检查支付状态" : "Check Status Again"}
                  </Button>
                  {menuId && (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => navigate(`/menu/${menuId}`)}
                    >
                      {isZh ? "返回菜单页面" : "Return to Menu"}
                    </Button>
                  )}
                  <div className="pt-2">
                    <Link
                      to="/support"
                      className="inline-flex items-center gap-1 text-xs text-stone hover:text-charcoal underline"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      {isZh ? "联系客服与技术支持" : "Need help? Contact support"}
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* 4. FAILED / ERROR STATE */}
            {status === "failed" && (
              <div className="flex flex-col items-center gap-4 py-2">
                <div className="w-14 h-14 rounded-full bg-destructive/10 flex items-center justify-center text-destructive">
                  <AlertTriangle className="w-8 h-8" />
                </div>
                <h1 className="text-2xl font-serif text-charcoal font-medium">
                  {isZh ? "无法确认支付" : "We couldn't confirm your payment"}
                </h1>
                <p className="text-sm text-stone max-w-sm">
                  {errorMessage ||
                    (isZh
                      ? "网络连接异常或尚未收到确认。请重试，或联系支持团队。"
                      : "We couldn't confirm your payment, please retry or reach out to support.")}
                </p>
                {referenceId && (
                  <p className="text-xs text-stone font-mono">
                    {isZh ? `参考编号: ${referenceId}` : `Ref: ${referenceId}`}
                  </p>
                )}

                <div className="w-full flex flex-col gap-2 mt-4">
                  <Button
                    variant="hero"
                    className="w-full gap-2"
                    onClick={() => verifyPayment(true)}
                  >
                    <RefreshCw className="w-4 h-4" />
                    {isZh ? "重新尝试确认" : "Retry Verification"}
                  </Button>
                  {menuId && (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => navigate(`/menu/${menuId}`)}
                    >
                      {isZh ? "返回菜单页面" : "Back to Menu"}
                    </Button>
                  )}
                  <div className="pt-2">
                    <Link
                      to="/support"
                      className="inline-flex items-center gap-1 text-xs text-stone hover:text-charcoal underline"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      {isZh ? "联系客服协助" : "Contact Support"}
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      <LegalFooter />
    </div>
  );
}
