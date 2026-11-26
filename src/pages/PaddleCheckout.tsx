/** ## Modification Guide: Dedicated Paddle checkout overlay page (/checkout/paddle?_ptxn=txn_...). */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notification } from "@/components/ui/alert";
import { PADDLE_CLIENT_ENV, PADDLE_CLIENT_TOKEN } from "@/config/paddle";
import {
  PADDLE_AUTO_OPEN_FALLBACK_MS,
  buildPaddleReturnUrl,
  ensurePaddleInitialized,
  extractSanitizedPaddleErrorCode,
  isValidPaddleTransactionId,
  loadPaddleSdk,
} from "@/lib/paddleSdk";
import { useLanguage } from "@/i18n/LanguageContext";

export default function PaddleCheckout() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const completedRef = useRef(false);

  const rawTxn = searchParams.get("_ptxn")?.trim() ?? null;
  const paymentId = searchParams.get("payment_id")?.trim() ?? null;
  const purpose = searchParams.get("purpose")?.trim() ?? null;
  const isUpdatePaymentMethod = purpose === "update_payment_method";
  const validTxnId = isValidPaddleTransactionId(rawTxn) ? rawTxn : null;

  useEffect(() => {
    if (!validTxnId) {
      setError("invalid_transaction");
      return;
    }

    let cancelled = false;
    let checkoutLoaded = false;
    let fallbackOpened = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let detachListener: (() => void) | null = null;
    completedRef.current = false;
    setError(null);

    const clearFallbackTimer = () => {
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    loadPaddleSdk()
      .then((paddle) => {
        if (cancelled) return;
        detachListener = ensurePaddleInitialized(
          paddle,
          {
            environment: PADDLE_CLIENT_ENV,
            token: PADDLE_CLIENT_TOKEN,
          },
          (event) => {
            if (cancelled) return;
            if (event?.name === "checkout.loaded") {
              checkoutLoaded = true;
              clearFallbackTimer();
              return;
            }
            if (event?.name === "checkout.error" || event?.type === "checkout.error") {
              clearFallbackTimer();
              const code = extractSanitizedPaddleErrorCode(event);
              console.error("[paddle-checkout] checkout_error", { code });
              setError("checkout_error");
              return;
            }
            if (event?.name === "checkout.completed") {
              completedRef.current = true;
              clearFallbackTimer();
              if (isUpdatePaymentMethod) {
                // [UNVERIFIED] Pending sandbox verification: close the Paddle overlay explicitly on update_payment_method completion.
                paddle.Checkout.close?.();
                navigate("/account/billing?payment_method_updated=1", { replace: true });
                return;
              }
              const resolvedTxn =
                typeof event.data?.transaction_id === "string" &&
                isValidPaddleTransactionId(event.data.transaction_id)
                  ? event.data.transaction_id
                  : validTxnId;
              navigate(buildPaddleReturnUrl(resolvedTxn, paymentId), { replace: true });
            } else if (event?.name === "checkout.closed" && !completedRef.current) {
              clearFallbackTimer();
              navigate(isUpdatePaymentMethod ? "/account/billing" : "/pricing", { replace: true });
            }
          }
        );

        fallbackTimer = setTimeout(() => {
          fallbackTimer = null;
          if (!cancelled && !checkoutLoaded && !fallbackOpened) {
            fallbackOpened = true;
            paddle.Checkout.open({ transactionId: validTxnId });
          }
        }, PADDLE_AUTO_OPEN_FALLBACK_MS);
      })
      .catch(() => {
        if (!cancelled) {
          setError("sdk_unavailable");
        }
      });

    return () => {
      cancelled = true;
      clearFallbackTimer();
      detachListener?.();
    };
  }, [validTxnId, paymentId, isUpdatePaymentMethod, navigate, retryCount]);

  if (error) {
    return (
      <div className="min-h-screen min-h-screen-dvh flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <Notification
            variant="error"
            title={t.messages.somethingWentWrong}
            actions={
              <div className="flex items-center gap-2">
                {(error === "sdk_unavailable" || error === "checkout_error") && (
                  <Button variant="outline" onClick={() => setRetryCount((c) => c + 1)}>
                    {t.common.retry}
                  </Button>
                )}
                <Button
                  variant="hero"
                  onClick={() =>
                    navigate(isUpdatePaymentMethod ? "/account/billing" : "/pricing", {
                      replace: true,
                    })
                  }
                >
                  {t.common.close}
                </Button>
              </div>
            }
          />
          <p className="text-xs text-center text-muted-foreground">{t.pricing?.merchantOfRecord}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-h-screen-dvh flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 text-muted-foreground max-w-sm text-center">
        <Loader2 className="w-6 h-6 animate-spin" />
        <p className="text-sm">{t.common.loading}</p>
        <p className="text-xs">{t.pricing?.merchantOfRecord}</p>
      </div>
    </div>
  );
}
