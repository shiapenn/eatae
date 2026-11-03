import { Notification } from "@/components/ui/alert";
/**
 * ## Modification Guide
 * Design: form, animation and sign-in use existing localized controls.
 * Logic: localStorage retains one request ID through login, tabs and transport failures.
 * Data: generate-menu owns quota and durable request authority; cancel stops this view, not server persistence.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { BookFlipContainer } from "@/components/BookFlipContainer";
import { InputForm } from "@/components/InputForm";
import { GeneratingState } from "@/components/GeneratingState";
import { MenuInput } from "@/types/menu";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { AuthModal } from "@/components/AuthModal";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import {
  readPendingGeneration,
  writePendingGeneration,
  clearPendingGeneration,
  PENDING_CLONE_KEY,
  type PendingGeneration,
} from "@/lib/pendingGeneration";
import { readServiceFailure, shouldRetainGenerationRequest } from "@/lib/serviceErrors";
import { Button } from "@/components/ui/button";
import { LegalFooter } from "@/components/legal";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";
import { useLanguage } from "@/i18n/LanguageContext";

type AppState = "hero" | "input" | "generating";

type IndexNavState = {
  startInput?: boolean;
  prefillInput?: MenuInput;
} | null;

/**
 * Compute initial page state synchronously from `history.state` so the first
 * paint already commits the correct screen (no hero → input flash on +Create,
 * no hero → output flash when arriving from MenuLibrary).
 */
function deriveInitialState(navState: IndexNavState): {
  appState: AppState;
  menuInput: MenuInput | null;
} {
  if (navState?.startInput) {
    return {
      appState: "input",
      menuInput: navState.prefillInput ?? null,
    };
  }
  return { appState: "hero", menuInput: null };
}

const Index = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { t } = useLanguage();

  // Seed all route-driven state synchronously from history.state — mount-only.
  // Subsequent same-route nav (e.g. another +Create click) re-mounts via the
  // one-shot cleaner below, so re-reading on every render isn't needed.
  const initial = useState(() => deriveInitialState(location.state as IndexNavState))[0];

  const [appState, setAppState] = useState<AppState>(() =>
    readPendingGeneration() ? "generating" : initial.appState
  );
  const [menuInput, setMenuInput] = useState<MenuInput | null>(initial.menuInput);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"signin" | "signup">("signup");
  const [generationError, setGenerationError] = useState<string | null>(null);

  // Refs for managing async operations safely
  const generationIdRef = useRef<number>(0);
  const activeRequestRef = useRef<string | null>(null);
  const autoResumedRequestRef = useRef<string | null>(null);

  // 1. Handle OAuth Redirect Errors & Params
  useEffect(() => {
    const params = new URLSearchParams(
      window.location.search || window.location.hash.replace(/^#/, "")
    );
    const err = params.get("error_description") || params.get("error");

    if (err) {
      toast.error(decodeURIComponent(err.replace(/\+/g, " ")));
      // Clean URL without refreshing
      navigate(window.location.pathname, { replace: true });
    }
  }, [navigate]);

  // 3. One-shot history cleaner — once we've consumed the inbound nav state
  //    (read synchronously into `initial` above), wipe it so a manual refresh
  //    or browser-back doesn't re-trigger viewMenu / startInput flows.
  //    Uses window.history.replaceState directly to avoid dispatching a
  //    React Router location update (which would re-render Index via
  //    useLocation()). React Router v6 stores user state under .usr;
  //    preserving the rest of history.state keeps Router's internal key intact.
  useEffect(() => {
    const s = (window.history.state?.usr ?? null) as IndexNavState;
    if (s && s.startInput) {
      window.history.replaceState(
        { ...window.history.state, usr: {} },
        "",
        window.location.pathname
      );
    }
    // Mount-only — handles the inbound state we already consumed.
  }, []);

  // 4. Core Generation Logic
  const generateMenu = useCallback(
    async (pending: PendingGeneration) => {
      if (activeRequestRef.current === pending.requestId) return;
      activeRequestRef.current = pending.requestId;
      const { input, requestId } = pending;
      // Track unique generation ID to prevent race conditions
      const currentGenId = ++generationIdRef.current;

      setMenuInput(input);
      setGenerationError(null);
      setAppState("generating");
      window.scrollTo({ top: 0, behavior: "smooth" });

      try {
        let result = await supabase.functions.invoke("generate-menu", {
          body: { input, requestId },
        });
        while (result.data?.pending === true && currentGenId === generationIdRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          if (currentGenId !== generationIdRef.current) return;
          result = await supabase.functions.invoke("generate-menu", { body: { input, requestId } });
        }
        const { data, error } = result;

        // If a newer generation has started, ignore this result
        if (currentGenId !== generationIdRef.current) return;

        if (error || data?.error) {
          // supabase-js collapses non-2xx responses; read the real payload.
          const failure = await readServiceFailure(error, data);
          if (currentGenId !== generationIdRef.current) return;
          // Refunded service/model failures and ambiguous transport failures keep the
          // request ID so Retry re-claims the same request; everything else is terminal.
          if (!shouldRetainGenerationRequest(failure.status, failure.code))
            clearPendingGeneration(requestId);
          const base =
            failure.kind === "limit_reached"
              ? t.messages.weeklyLimitReached
              : failure.code === "premium_option_restricted"
                ? t.messages.premiumOptionRestricted
                : failure.code === "input_too_long"
                  ? t.messages.generationInputTooLong
                  : failure.kind === "rate_limited"
                    ? t.messages.generationRateLimited
                    : failure.kind === "unavailable"
                      ? t.messages.generationUnavailable
                      : t.messages.failedToGenerateMenu;
          console.error("Menu generation failed", {
            status: failure.status,
            code: failure.code,
            reference: failure.reference,
          });
          throw new Error(
            failure.kind === "unavailable"
              ? `${base} ${t.messages.errorReference.replace("{{ref}}", failure.reference)}`
              : base
          );
        }

        if (data?.menu) {
          if (typeof data.menuId !== "string") throw new Error(t.messages.somethingWentWrong);
          clearPendingGeneration(requestId);
          navigate(`/menu/${data.menuId}`, { replace: true });
        } else {
          throw new Error(t.messages.somethingWentWrong);
        }
      } catch (error) {
        if (currentGenId !== generationIdRef.current) return;

        console.error("Chef Error:", error);
        const message = error instanceof Error ? error.message : t.messages.somethingWentWrong;
        setGenerationError(message);
        toast.error(message);
        // Never leave a blank screen: only return to the menu if one exists.
        setAppState("input");
      } finally {
        if (activeRequestRef.current === requestId) activeRequestRef.current = null;
      }
    },
    [navigate, t.messages]
  );

  useEffect(() => {
    if (authLoading) return;
    const source = localStorage.getItem(PENDING_CLONE_KEY);
    if (user && source) {
      navigate(`/menu/${source}`, { replace: true });
      return;
    }
    const pending = readPendingGeneration();
    if (!pending || !user) return;
    // Resume once per mounted request. Locale/profile rerenders must not replay
    // an ambiguous failure; only an explicit Retry may do that.
    if (autoResumedRequestRef.current === pending.requestId) return;
    autoResumedRequestRef.current = pending.requestId;
    setShowAuthModal(false);
    void generateMenu(pending);
  }, [user, authLoading, generateMenu, navigate]);

  useEffect(() => {
    if (!authLoading && !user && readPendingGeneration()) setShowAuthModal(true);
  }, [user, authLoading]);

  useEffect(
    () => () => {
      generationIdRef.current++;
    },
    []
  );

  // Handlers
  const handleStart = () => {
    setAppState("input");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGenerate = (input: MenuInput) => {
    let pending: PendingGeneration;
    try {
      pending = writePendingGeneration(input);
    } catch {
      toast.error(t.messages.somethingWentWrong);
      return;
    }
    setMenuInput(input);
    setGenerationError(null);
    if (!user) {
      setAuthModalMode("signin");
      setShowAuthModal(true);
      return;
    }
    autoResumedRequestRef.current = pending.requestId;
    void generateMenu(pending);
  };

  const handleCancel = () => {
    generationIdRef.current++;
    const pending = readPendingGeneration();
    if (pending) {
      setMenuInput(pending.input);
      clearPendingGeneration(pending.requestId);
    }
    activeRequestRef.current = null;
    setShowAuthModal(false);
    setGenerationError(null);
    setAppState("input");
  };

  const handleCreateNew = () => {
    setMenuInput(null);
    setAppState("input");
  };

  const openAuthModal = (mode: "signin" | "signup") => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  // UI State Helpers
  const isGenerating = appState === "generating";

  return (
    <main
      className={`bg-transparent flex flex-col transition-colors duration-slow ${
        appState === "hero"
          ? "h-screen min-h-screen-dvh overflow-hidden"
          : "min-h-screen min-h-screen-dvh"
      }`}
    >
      {/* Header hidden only during active generation for clean focus */}
      <Seo meta={ROUTE_SEO.home} />

      {!isGenerating && (
        <AppHeader
          user={user}
          onSignIn={() => openAuthModal("signin")}
          onSignUp={() => openAuthModal("signup")}
          onCreateNew={handleCreateNew}
          showCreateButton={false}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal("signup")}
        />
      )}

      <div className={`flex-1 flex flex-col min-h-0 ${!isGenerating ? "pt-16" : ""}`}>
        {appState === "hero" && <BookFlipContainer onStart={handleStart} />}

        {appState === "input" && (
          <>
            {generationError && (
              <div className="mx-auto w-full max-w-2xl px-4 pt-6">
                <Notification variant="error" title={t.messages.failedToGenerateMenu}>
                  <p>{generationError}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const pending = readPendingGeneration();
                      if (pending) void generateMenu(pending);
                      else if (menuInput) handleGenerate(menuInput);
                    }}
                  >
                    {t.common.retry}
                  </Button>
                </Notification>
              </div>
            )}
            <InputForm onGenerate={handleGenerate} initialInput={menuInput} />
          </>
        )}

        {appState === "generating" && (
          <div>
            <GeneratingState onComplete={() => {}} />
            <div className="fixed bottom-8 inset-x-0 text-center">
              <Button variant="link" size="sm" onClick={handleCancel}>
                {t.generating.cancel}
              </Button>
            </div>
          </div>
        )}
      </div>

      {!isGenerating && <LegalFooter />}

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
    </main>
  );
};

export default Index;
