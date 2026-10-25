// Optimized auth hook with synchronous session hydration.
//
// ## Modification Guide
// - Initial `user` / `session` are seeded synchronously from the persisted
//   Supabase token in localStorage (`sb-<project-ref>-auth-token`). This
//   eliminates the "auth buttons → avatar" flicker that previously happened
//   on every page mount while `supabase.auth.getSession()` resolved.
// - `loading` therefore starts `false`. It is only set true while we're
//   actively re-validating (we currently don't — `onAuthStateChange` fires
//   `INITIAL_SESSION` synchronously and reconciles any stale optimistic read).
// - To swap storage backends (e.g. cookies), update `readPersistedSession`
//   below; the rest of the hook is storage-agnostic.

import { useState, useEffect } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// Free-tier profile/plan/usage defaults, created idempotently once per signed-in user per
// page load. Every server path also treats a missing row as free, so a failure here is
// non-blocking and only logged.
const ensuredAccounts = new Set<string>();
function ensureAccountRows(userId: string) {
  if (ensuredAccounts.has(userId)) return;
  ensuredAccounts.add(userId);
  void supabase.rpc("ensure_account_rows").then(({ error }) => {
    if (error) {
      ensuredAccounts.delete(userId);
      console.warn("Account defaults could not be confirmed", { code: error.code });
    }
  });
}

interface UseAuthReturn {
  user: User | null;
  session: Session | null;
  loading: boolean;
  waitlistStatus: string | null;
  waitlistIntent: string[] | null;
  refetchWaitlistStatus: () => Promise<void>;
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const PROJECT_REF = (() => {
  if (!SUPABASE_URL) return null;
  try {
    return new URL(SUPABASE_URL).hostname.split(".")[0] || null;
  } catch {
    return null;
  }
})();
const STORAGE_KEY = PROJECT_REF ? `sb-${PROJECT_REF}-auth-token` : null;
/**
 * Synchronously read the persisted Supabase session from localStorage.
 * Returns null if missing, malformed, or expired. Never throws.
 */
function readPersistedSession(): { session: Session; user: User } | null {
  if (typeof window === "undefined" || !STORAGE_KEY) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session> | null;
    if (!parsed || !parsed.access_token || !parsed.user) return null;
    // Treat clearly-expired tokens as no session so we don't paint a stale user.
    if (typeof parsed.expires_at === "number" && parsed.expires_at * 1000 < Date.now()) {
      return null;
    }
    return { session: parsed as Session, user: parsed.user as User };
  } catch {
    return null;
  }
}

export function useAuth(): UseAuthReturn {
  const initial = readPersistedSession();
  const [user, setUser] = useState<User | null>(initial?.user ?? null);
  const [session, setSession] = useState<Session | null>(initial?.session ?? null);
  // First paint is final-shape — no spinner needed. `onAuthStateChange`
  // reconciles asynchronously if our optimistic read was stale.
  // If the synchronous seed found a session, first paint is already final and
  // no consumer needs to wait. If it did not, we cannot conclude "signed out"
  // yet: on Lovable preview surfaces the session is brokered asynchronously
  // from the editor over postMessage, so we stay `loading` until the first
  // auth event (or the getSession fallback below) settles.
  const [loading, setLoading] = useState(!initial);
  const [waitlistStatus, setWaitlistStatus] = useState<string | null>(null);
  const [waitlistIntent, setWaitlistIntent] = useState<string[] | null>(null);

  const fetchWaitlistStatus = async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("waitlist_status, waitlist_intent")
      .eq("user_id", userId)
      .single();

    if (!error && data) {
      setWaitlistStatus(data.waitlist_status);
      setWaitlistIntent(data.waitlist_intent);
    }
  };

  const refetchWaitlistStatus = async () => {
    if (user?.id) {
      await fetchWaitlistStatus(user.id);
    }
  };

  useEffect(() => {
    // onAuthStateChange fires INITIAL_SESSION asynchronously. Guard the
    // state updates with identity checks so a refire with the same user
    // doesn't trigger a spurious re-render after the optimistic seed.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession((prev) => (prev?.access_token === nextSession?.access_token ? prev : nextSession));
      setUser((prev) => (prev?.id === nextSession?.user?.id ? prev : (nextSession?.user ?? null)));
      setLoading(false);

      if (nextSession?.user?.id) {
        // Defer profile read so it never blocks the auth state commit.
        const userId = nextSession.user.id;
        setTimeout(() => {
          ensureAccountRows(userId);
          fetchWaitlistStatus(userId);
        }, 0);
      } else {
        setWaitlistStatus(null);
        setWaitlistIntent(null);
      }
    });

    // If we seeded optimistically from storage, kick off the waitlist fetch
    // immediately so its UI doesn't wait for the next auth event.
    if (initial?.user?.id) {
      ensureAccountRows(initial.user.id);
      fetchWaitlistStatus(initial.user.id);
    }

    // Safety net: if no auth event ever arrives (e.g. the preview broker times
    // out), resolve `loading` from an explicit session read so route guards are
    // never stuck waiting.
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setSession((prev) =>
        prev?.access_token === data.session?.access_token ? prev : data.session
      );
      setUser((prev) =>
        prev?.id === data.session?.user?.id ? prev : (data.session?.user ?? null)
      );
      setLoading(false);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  return { user, session, loading, waitlistStatus, waitlistIntent, refetchWaitlistStatus };
}
