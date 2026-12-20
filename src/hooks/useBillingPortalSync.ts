/**
 * useBillingPortalSync.ts
 * Portal/checkout return polling lifecycle, mount-safe delay helper, safety timeout,
 * and focus/visibility refetch wiring for AccountBilling.
 */

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useFocusVisibilityRefetch } from "@/hooks/useFocusVisibilityRefetch";

export type PortalIntent = "cancel" | "update" | "manage" | "payment_method";

export function readPortalIntent(raw: string | null): PortalIntent | null {
  if (!raw) return null;
  try {
    const intent = (JSON.parse(raw) as { intent?: unknown }).intent;
    return intent === "cancel" || intent === "update" ? intent : "manage";
  } catch {
    return "manage";
  }
}

interface UseBillingPortalSyncOptions {
  portalReturnKey: string;
  syncTimeoutMs: number;
  syncIntervalMs: number;
  paymentMethodPollIntervalMs: number;
  hasUser: boolean;
  paymentMethodUpdatedMessage: string;
  navigate: (to: string, options?: { replace?: boolean }) => void;
  checkSubscription: (opts?: { background?: boolean }) => Promise<{
    state?: string;
    status?: string;
    subscribed?: boolean;
  } | null>;
  refreshUsage: () => Promise<unknown>;
}

export function useBillingPortalSync({
  portalReturnKey,
  syncTimeoutMs,
  syncIntervalMs,
  paymentMethodPollIntervalMs,
  hasUser,
  paymentMethodUpdatedMessage,
  navigate,
  checkSubscription,
  refreshUsage,
}: UseBillingPortalSyncOptions) {
  const [syncing, setSyncing] = useState(false);

  const paymentMethodUpdatedToastRef = useRef(paymentMethodUpdatedMessage);
  paymentMethodUpdatedToastRef.current = paymentMethodUpdatedMessage;

  const checkRef = useRef(checkSubscription);
  const refreshRef = useRef(refreshUsage);
  checkRef.current = checkSubscription;
  refreshRef.current = refreshUsage;

  const runPortalPollRef = useRef<(intent: PortalIntent) => void>(() => {});
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const actionTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    const timers = actionTimersRef.current;
    return () => {
      mountedRef.current = false;
      for (const timer of timers) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const waitWhileMounted = (ms: number): Promise<boolean> =>
    new Promise((resolve) => {
      if (!mountedRef.current) {
        resolve(false);
        return;
      }
      const timer = setTimeout(() => {
        actionTimersRef.current.delete(timer);
        resolve(mountedRef.current);
      }, ms);
      actionTimersRef.current.add(timer);
    });

  useEffect(() => {
    let active = true;
    const clearPollTimer = () => {
      if (pollTimerRef.current !== null) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    const runPortalPoll = (intent: PortalIntent) => {
      clearPollTimer();
      const started = Date.now();
      const intervalMs = intent === "payment_method" ? paymentMethodPollIntervalMs : syncIntervalMs;
      setSyncing(true);
      const poll = async () => {
        if (!active) return;
        let status = null;
        try {
          status = await checkRef.current({ background: true });
        } catch {
          // Swallow transient poll errors; safety timeout ensures spinner always clears.
        }
        if (!active) return;
        const settled =
          status !== null &&
          (intent === "payment_method"
            ? status.state !== "past_due" && status.status !== "past_due"
            : intent !== "cancel" ||
              status.state === "cancel_scheduled" ||
              status.state === "ended" ||
              !status.subscribed);
        if (settled) {
          if (intent === "payment_method") {
            try {
              await refreshRef.current();
            } catch {
              // Usage refresh is best-effort once subscription status settles.
            }
          }
          if (!active) return;
          setSyncing(false);
          return;
        }
        if (Date.now() - started >= syncTimeoutMs) {
          setSyncing(false);
          return;
        }
        pollTimerRef.current = setTimeout(poll, intervalMs);
      };
      void poll();
    };
    runPortalPollRef.current = runPortalPoll;

    const intent = readPortalIntent(sessionStorage.getItem(portalReturnKey));
    const params = new URLSearchParams(window.location.search);
    const hasPaymentMethodUpdated = params.get("payment_method_updated") === "1";
    const hasSuccess = params.get("success") === "true";
    if (hasPaymentMethodUpdated) {
      sessionStorage.removeItem(portalReturnKey);
      toast.success(paymentMethodUpdatedToastRef.current);
      params.delete("payment_method_updated");
      const nextSearch = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`
      );
      runPortalPoll("payment_method");
    } else if (intent || hasSuccess) {
      sessionStorage.removeItem(portalReturnKey);
      if (hasSuccess) navigate("/account/billing", { replace: true });
      runPortalPoll(intent ?? "manage");
    }

    return () => {
      active = false;
      clearPollTimer();
    };
  }, [navigate, paymentMethodPollIntervalMs, portalReturnKey, syncIntervalMs, syncTimeoutMs]);

  // Safety timeout: "Updating your subscription..." spinner must never stay stuck indefinitely.
  useEffect(() => {
    if (!syncing) return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active || !mountedRef.current) return;
      void Promise.all([checkRef.current({ background: true }), refreshRef.current()]).finally(
        () => {
          if (active && mountedRef.current) {
            setSyncing(false);
          }
        }
      );
    }, syncTimeoutMs);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [syncing, syncTimeoutMs]);

  useFocusVisibilityRefetch(() => {
    const pendingIntent = readPortalIntent(sessionStorage.getItem(portalReturnKey));
    if (pendingIntent) {
      sessionStorage.removeItem(portalReturnKey);
      runPortalPollRef.current(pendingIntent);
    } else {
      void checkRef.current({ background: true });
    }
  }, hasUser);

  return { syncing, setSyncing, waitWhileMounted, mountedRef };
}
