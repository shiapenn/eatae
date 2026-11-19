import { useEffect, useRef } from "react";

const FOCUS_DEBOUNCE_MS = 150;
const FOCUS_COOLDOWN_MS = 500;

/**
 * Shared debounced window-focus and tab-visibility refetch hook.
 * Calls `onRefetch` at most once per cooldown window when the tab becomes active.
 */
export function useFocusVisibilityRefetch(onRefetch: () => void, enabled = true) {
  const callbackRef = useRef(onRefetch);
  callbackRef.current = onRefetch;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let focusTimer: ReturnType<typeof setTimeout> | undefined;
    let lastFocusRefetchAt = 0;

    const onFocusOrVisible = () => {
      if (document.visibilityState === "hidden") return;
      clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        if (!active) return;
        const now = Date.now();
        if (now - lastFocusRefetchAt < FOCUS_COOLDOWN_MS) return;
        lastFocusRefetchAt = now;
        callbackRef.current();
      }, FOCUS_DEBOUNCE_MS);
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      active = false;
      clearTimeout(focusTimer);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [enabled]);
}
