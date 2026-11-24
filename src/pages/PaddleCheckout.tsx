/** ## Modification Guide: Dedicated Paddle checkout overlay page (/checkout/paddle?_ptxn=txn_...). */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notification } from "@/components/ui/alert";
import { PADDLE_CLIENT_ENV, PADDLE_CLIENT_TOKEN } from "@/config/paddle";
import { loadPaddleSdk } from "@/lib/paddleSdk";
import { useLanguage } from "@/i18n/LanguageContext";

const PADDLE_TXN_ID_RE = /^txn_[A-Za-z0-9]+$/;

export function isValidPaddleTransactionId(value: string | null): value is string {
  return typeof value === "string" && PADDLE_TXN_ID_RE.test(value.trim());
}

export function buildPaddleReturnUrl(transactionId: string, paymentId?: string | null): string {
  const params = new URLSearchParams();
  params.set("session_id", transactionId);
  if (paymentId && paymentId.trim().length > 0) {
    params.set("payment_id", paymentId.trim());
  }
  return `/checkout/return?${params.toString()}`;
}

export default function PaddleCheckout() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const completedRef = useRef(false);

  const rawTxn = searchParams.get("_ptxn")?.trim() ?? null;
  const paymentId = searchParams.get("payment_id")?.trim() ?? null;
  const validTxnId = isValidPaddleTransactionId(rawTxn) ? rawTxn : null;

  useEffect(() => {
    if (!validTxnId) {
      setError("invalid_transaction");
      return;
    }

    let cancelled = false;
    completedRef.current = false;
    setError(null);

    loadPaddleSdk()
      .then((paddle) => {
        if (cancelled) return;
        if (PADDLE_CLIENT_ENV === "sandbox") {
          paddle.Environment?.set("sandbox");
        }
        paddle.Initialize({
          token: PADDLE_CLIENT_TOKEN,
          eventCallback: (event) => {
            if (cancelled) return;
            if (event?.name === "checkout.completed") {
              completedRef.current = true;
              const resolvedTxn =
                typeof event.data?.transaction_id === "string" &&
                isValidPaddleTransactionId(event.data.transaction_id)
                  ? event.data.transaction_id
                  : validTxnId;
              navigate(buildPaddleReturnUrl(resolvedTxn, paymentId), { replace: true });
            } else if (event?.name === "checkout.closed" && !completedRef.current) {
              navigate("/pricing", { replace: true });
            }
          },
        });
        paddle.Checkout.open({ transactionId: validTxnId });
      })
      .catch(() => {
        if (!cancelled) {
          setError("sdk_unavailable");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [validTxnId, paymentId, navigate, retryCount]);

  if (error) {
    return (
      <div className="min-h-screen min-h-screen-dvh flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <Notification
            variant="error"
            title={t.messages.somethingWentWrong}
            actions={
              <div className="flex items-center gap-2">
                {error === "sdk_unavailable" && (
                  <Button variant="outline" onClick={() => setRetryCount((c) => c + 1)}>
                    {t.common.retry}
                  </Button>
                )}
                <Button variant="hero" onClick={() => navigate("/pricing", { replace: true })}>
                  {t.common.back}
                </Button>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-h-screen-dvh flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin" />
        <p className="text-sm">{t.common.loading}</p>
      </div>
    </div>
  );
}
