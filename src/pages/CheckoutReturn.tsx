// Checkout Return Page
// Reconciles checkout session completion and guides the user.

import { useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { AppHeader } from "@/components/AppHeader";
import { AuthModal } from "@/components/AuthModal";
import { LegalFooter } from "@/components/legal";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Notification } from "@/components/ui/alert";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { readServiceFailure, clientReference } from "@/lib/serviceErrors";
import {
  readMenuId,
  readPurchaseType,
  successSecondaryTarget,
  type PurchaseType,
} from "@/lib/checkoutReturn";
import { fillCopy } from "@/lib/localeFormat";
import {
  CheckCircle2,
  Clock,
  Loader2,
  LogIn,
  ArrowRight,
  RefreshCw,
  HelpCircle,
  Sparkles,
} from "lucide-react";

type ReturnStatus =
  | "sign_in_required"
  | "confirming"
  | "unlocked"
  | "processing"
  | "disputed"
  | "refunded"
  | "not_found"
  | "failed";
/** Confirmation polling: every 2 s for up to 30 s. */
const POLL_INTERVAL_MS = 2000;
const MAX_POLL_ATTEMPTS = 15;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default function CheckoutReturn() {
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { t } = useLanguage();
  const copy = t.checkoutReturn;

  const paymentId = searchParams.get("payment_id");
  const sessionId = searchParams.get("session_id");
  const queryMenuId = searchParams.get("menu_id");

  const [status, setStatus] = useState<ReturnStatus>("confirming");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const [pollAttempt, setPollAttempt] = useState(0);
  const [purchaseType, setPurchaseType] = useState<PurchaseType | null>(null);
  const [resolvedMenuId, setResolvedMenuId] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const menuId = queryMenuId || resolvedMenuId;

  const activeRef = useRef(true);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyRef = useRef(copy);
  copyRef.current = copy;
  const rateLimitErrorRef = useRef(t.billing.errors.rate_limit_exceeded);
  rateLimitErrorRef.current = t.billing.errors.rate_limit_exceeded;

  const clearPollTimer = () => {
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const verifyPayment = useCallback(
    async (isManualRetry = false) => {
      const validPaymentId = paymentId && UUID_RE.test(paymentId) ? paymentId : null;
      if (paymentId && !validPaymentId) {
        setStatus("not_found");
        return;
      }
      if (!validPaymentId && !sessionId && !queryMenuId) {
        setStatus("failed");
        setReferenceId(clientReference());
        setErrorMessage(copyRef.current.missingIdentifier);
        return;
      }

      if (isManualRetry) {
        setStatus("confirming");
        setErrorMessage(null);
        setReferenceId(null);
        setPollAttempt(0);
      }

      const maxAttempts = MAX_POLL_ATTEMPTS;
      let attempt = 0;

      const runPoll = async () => {
        if (!activeRef.current) return;
        attempt++;
        setPollAttempt(attempt);

        try {
          const { data, error } = await supabase.functions.invoke("get-payment-status", {
            body: {
              payment_id: paymentId ?? undefined,
              session_id: sessionId ?? undefined,
            },
          });

          if (!activeRef.current) return;

          // Network or server error (404, 5xx, gateway error)
          if (error) {
            const failure = await readServiceFailure(error, data);
            if (failure.code === "payment_not_found" && sessionId?.startsWith("txn_")) {
              if (attempt < maxAttempts) {
                clearPollTimer();
                pollTimerRef.current = setTimeout(runPoll, POLL_INTERVAL_MS);
              } else {
                setStatus("processing");
              }
              return;
            }
            if (
              failure.kind === "not_found" ||
              failure.code === "payment_not_found" ||
              failure.code === "invalid_payment_id"
            ) {
              setStatus("not_found");
              return;
            }
            console.error("[CHECKOUT-RETURN] Verification error:", {
              status: failure.status,
              code: failure.code,
              reference: failure.reference,
              error,
            });
            setStatus("failed");
            setReferenceId(failure.reference);
            setErrorMessage(
              failure.kind === "rate_limited"
                ? rateLimitErrorRef.current
                : copyRef.current.verifyFailed
            );
            return;
          }

          const serverMenuId = readMenuId(data);
          if (serverMenuId) {
            setResolvedMenuId(serverMenuId);
          }

          if (data?.unlocked || data?.status === "paid") {
            setPurchaseType(readPurchaseType(data));
            setStatus("unlocked");
            return;
          }

          if (data?.status === "disputed") {
            setStatus("disputed");
            return;
          }

          if (data?.status === "refunded" || data?.status === "partially_refunded") {
            setStatus("refunded");
            return;
          }

          if (
            data?.status === "failed" ||
            data?.status === "expired" ||
            data?.status === "canceled"
          ) {
            setStatus("failed");
            setErrorMessage(copyRef.current.paymentNotCompleted);
            return;
          }

          // Payment still pending confirmation
          if (attempt < maxAttempts) {
            clearPollTimer();
            pollTimerRef.current = setTimeout(runPoll, POLL_INTERVAL_MS);
          } else {
            // Reached 30s timeout without final confirmation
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
          setErrorMessage(copyRef.current.connectFailed);
        }
      };

      void runPoll();
    },
    [paymentId, sessionId, queryMenuId]
  );

  useEffect(() => {
    activeRef.current = true;
    if (authLoading) return;

    if (!user) {
      setStatus("sign_in_required");
      return;
    }

    setStatus("confirming");
    void verifyPayment();

    return () => {
      activeRef.current = false;
      clearPollTimer();
    };
  }, [authLoading, user, verifyPayment]);

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader user={user} />

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 md:p-8">
        <Card className="w-full max-w-lg border-stone/20 bg-card/90 backdrop-blur-sm shadow-md">
          <CardContent className="pt-8 pb-8 px-6 text-center">
            {/* 0. SIGN-IN REQUIRED STATE */}
            {status === "sign_in_required" && (
              <div className="flex flex-col items-center gap-4 py-4">
                <div className="w-14 h-14 rounded-full bg-gold/10 flex items-center justify-center text-gold">
                  <LogIn className="w-7 h-7" />
                </div>
                <h1 className="text-2xl font-serif text-charcoal font-medium">
                  {copy.signInRequiredTitle}
                </h1>
                <p className="text-sm text-stone max-w-sm">{copy.signInRequiredBody}</p>
                <div className="w-full mt-2">
                  <Button variant="hero" className="w-full" onClick={() => setAuthModalOpen(true)}>
                    {copy.signInButton}
                  </Button>
                </div>
              </div>
            )}

            {/* 1. CONFIRMING STATE */}
            {status === "confirming" && (
              <div className="flex flex-col items-center gap-4 py-4">
                <div className="w-14 h-14 rounded-full bg-gold/10 flex items-center justify-center text-gold animate-pulse">
                  <Loader2 className="w-7 h-7 animate-spin" />
                </div>
                <h1 className="text-2xl font-serif text-charcoal font-medium">
                  {copy.confirmingTitle}
                </h1>
                <p className="text-sm text-stone max-w-sm">{copy.confirmingBody}</p>
                {pollAttempt > 3 && (
                  <p className="text-xs text-caption">
                    {fillCopy(copy.syncing, {
                      seconds: (pollAttempt * POLL_INTERVAL_MS) / 1000,
                    })}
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
                      {copy.menuPassBadge}
                    </span>
                  )}
                  <h1 className="text-2xl font-serif text-charcoal font-semibold">
                    {purchaseType === "subscription"
                      ? copy.subscriptionUnlockedTitle
                      : copy.unlockedTitle}
                  </h1>
                </div>

                <p className="text-sm text-stone max-w-md">
                  {purchaseType === "subscription"
                    ? copy.subscriptionConfirmed
                    : copy.menuPassConfirmed}
                </p>

                <div className="w-full flex flex-col sm:flex-row gap-3 mt-4">
                  {purchaseType === "subscription" ? (
                    <Button variant="hero" className="flex-1 gap-2" asChild>
                      <Link to="/menu">
                        {copy.viewMenus}
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </Button>
                  ) : menuId ? (
                    <Button variant="hero" className="flex-1 gap-2" asChild>
                      <Link to={`/menu/${menuId}`}>
                        {copy.viewFullMenu}
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </Button>
                  ) : (
                    <Button variant="hero" className="flex-1" asChild>
                      <Link to={successSecondaryTarget(purchaseType).route}>
                        {copy[successSecondaryTarget(purchaseType).labelKey]}
                      </Link>
                    </Button>
                  )}
                  {(purchaseType === "subscription" || Boolean(menuId)) && (
                    <Button variant="outline" className="flex-1" asChild>
                      <Link to={successSecondaryTarget(purchaseType).route}>
                        {copy[successSecondaryTarget(purchaseType).labelKey]}
                      </Link>
                    </Button>
                  )}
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
                  {copy.processingTitle}
                </h1>
                <p className="text-sm text-stone max-w-sm">{copy.processingBody}</p>

                <div className="w-full flex flex-col gap-2 mt-4">
                  <Button
                    variant="hero"
                    className="w-full gap-2"
                    onClick={() => verifyPayment(true)}
                  >
                    <RefreshCw className="w-4 h-4" />
                    {copy.checkAgain}
                  </Button>
                  <Button variant="outline" className="w-full" asChild>
                    <Link to="/account/billing">{copy.billingPurchases}</Link>
                  </Button>
                  {menuId && (
                    <Button variant="outline" className="w-full" asChild>
                      <Link to={`/menu/${menuId}`}>{copy.returnToMenu}</Link>
                    </Button>
                  )}
                  <div className="pt-2">
                    <Link
                      to="/support"
                      className="inline-flex items-center gap-1 text-xs text-stone hover:text-charcoal underline"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      {copy.needHelp}
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* 3b. DISPUTED / REFUNDED FINAL STATES */}
            {(status === "disputed" || status === "refunded") && (
              <div className="flex flex-col items-center gap-4 py-2">
                <h1 className="sr-only">
                  {status === "disputed" ? copy.disputedTitle : copy.refundedTitle}
                </h1>
                <Notification
                  variant="error"
                  title={
                    <span aria-hidden="true">
                      {status === "disputed" ? copy.disputedTitle : copy.refundedTitle}
                    </span>
                  }
                >
                  <p>{status === "disputed" ? copy.disputedBody : copy.refundedBody}</p>
                </Notification>

                <div className="w-full flex flex-col gap-2 mt-4">
                  {menuId && (
                    <Button variant="outline" className="w-full" asChild>
                      <Link to={`/menu/${menuId}`}>{copy.backToMenu}</Link>
                    </Button>
                  )}
                  <div className="pt-2">
                    <Link
                      to="/support"
                      className="inline-flex items-center gap-1 text-xs text-stone hover:text-charcoal underline"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      {copy.contactSupport}
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* 3c. NOT FOUND / MALFORMED / FOREIGN PAYMENT ID */}
            {status === "not_found" && (
              <div className="flex flex-col items-center gap-4 py-2">
                <h1 className="sr-only">{copy.notFoundTitle}</h1>
                <Notification
                  variant="error"
                  title={<span aria-hidden="true">{copy.notFoundTitle}</span>}
                >
                  <p>{copy.notFoundBody}</p>
                </Notification>

                <div className="w-full flex flex-col sm:flex-row gap-3 mt-4">
                  <Button variant="hero" className="flex-1" asChild>
                    <Link to="/account/purchased-menus">{copy.purchasedMenus}</Link>
                  </Button>
                  <Button variant="outline" className="flex-1" asChild>
                    <Link to="/account/billing">{copy.billingPurchases}</Link>
                  </Button>
                </div>
              </div>
            )}

            {/* 4. FAILED / ERROR STATE */}
            {status === "failed" && (
              <div className="flex flex-col items-center gap-4 py-2">
                {/* The page's single h1 carries the title for assistive tech; the visible
                    notice title is decorative so the title is announced once, not twice. */}
                <h1 className="sr-only">{copy.failedTitle}</h1>
                <Notification
                  variant="error"
                  title={<span aria-hidden="true">{copy.failedTitle}</span>}
                >
                  <p>{errorMessage || copy.failedBody}</p>
                  {referenceId && (
                    <p className="text-xs text-stone font-mono">
                      {fillCopy(copy.reference, { id: referenceId })}
                    </p>
                  )}
                </Notification>

                <div className="w-full flex flex-col gap-2 mt-4">
                  <Button
                    variant="hero"
                    className="w-full gap-2"
                    onClick={() => verifyPayment(true)}
                  >
                    <RefreshCw className="w-4 h-4" />
                    {copy.retryVerification}
                  </Button>
                  {menuId && (
                    <Button variant="outline" className="w-full" asChild>
                      <Link to={`/menu/${menuId}`}>{copy.backToMenu}</Link>
                    </Button>
                  )}
                  <div className="pt-2">
                    <Link
                      to="/support"
                      className="inline-flex items-center gap-1 text-xs text-stone hover:text-charcoal underline"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      {copy.contactSupport}
                    </Link>
                  </div>
                </div>
              </div>
            )}

            <p className="text-xs text-muted-foreground mt-6 pt-4 border-t border-stone/10">
              {copy.merchantOfRecord}
            </p>
          </CardContent>
        </Card>
      </main>

      <LegalFooter />
      <AuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        defaultMode="signin"
        redirectUri={typeof window !== "undefined" ? window.location.href : undefined}
      />
    </div>
  );
}
