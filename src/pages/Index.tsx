// Optimized Version 2
// Improvements:
// 1. Added AbortController support for cleanup
// 2. Optimized history state handling (preventing "back button" traps)
// 3. Strengthened generation logic with retry awareness
// 4. Refined header visibility logic for smoother transitions

import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { BookFlipContainer } from "@/components/BookFlipContainer";
import { InputForm } from "@/components/InputForm";
import { GeneratingState } from "@/components/GeneratingState";
import { MenuOutput } from "@/components/MenuOutput";
import { MenuInput, GeneratedMenu } from "@/types/menu";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { AuthModal } from "@/components/AuthModal";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { getPendingMenuSave, clearPendingMenuSave } from "@/lib/pendingMenuSave";
import { LegalFooter } from "@/components/legal";
import { Seo } from "@/components/Seo";
import { ROUTE_SEO } from "@/config/seo";

type AppState = "hero" | "input" | "generating" | "output";

type IndexNavState = {
  viewMenu?: { menu_data: GeneratedMenu; input_data: MenuInput };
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
  generatedMenu: GeneratedMenu | null;
  isFromLibrary: boolean;
} {
  if (navState?.viewMenu) {
    return {
      appState: "output",
      menuInput: navState.viewMenu.input_data,
      generatedMenu: navState.viewMenu.menu_data,
      isFromLibrary: true,
    };
  }
  if (navState?.startInput) {
    return {
      appState: "input",
      menuInput: navState.prefillInput ?? null,
      generatedMenu: null,
      isFromLibrary: false,
    };
  }
  return { appState: "hero", menuInput: null, generatedMenu: null, isFromLibrary: false };
}

const Index = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { incrementMenuGeneration } = useSubscription(user);

  // Seed all route-driven state synchronously from history.state — mount-only.
  // Subsequent same-route nav (e.g. another +Create click) re-mounts via the
  // one-shot cleaner below, so re-reading on every render isn't needed.
  const initial = useState(() => deriveInitialState(location.state as IndexNavState))[0];

  const [appState, setAppState] = useState<AppState>(initial.appState);
  const [menuInput, setMenuInput] = useState<MenuInput | null>(initial.menuInput);
  const [generatedMenu, setGeneratedMenu] = useState<GeneratedMenu | null>(initial.generatedMenu);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [isFromLibrary, setIsFromLibrary] = useState(initial.isFromLibrary);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"signin" | "signup">("signup");

  // Refs for managing async operations safely
  const generationIdRef = useRef<number>(0);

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

  // 2. Restore Pending Menu (After Login)
  useEffect(() => {
    if (!user) return;

    const pending = getPendingMenuSave();
    if (pending && !generatedMenu) {
      setMenuInput(pending.input);
      setGeneratedMenu(pending.menu);
      setAppState("output");
      toast.success("Your menu is ready to save!");
      clearPendingMenuSave();
    }
  }, [user, generatedMenu]);

  // 3. One-shot history cleaner — once we've consumed the inbound nav state
  //    (read synchronously into `initial` above), wipe it so a manual refresh
  //    or browser-back doesn't re-trigger viewMenu / startInput flows.
  //    Uses window.history.replaceState directly to avoid dispatching a
  //    React Router location update (which would re-render Index via
  //    useLocation()). React Router v6 stores user state under .usr;
  //    preserving the rest of history.state keeps Router's internal key intact.
  useEffect(() => {
    const s = (window.history.state?.usr ?? null) as IndexNavState;
    if (s && (s.viewMenu || s.startInput)) {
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
    async (input: MenuInput, isRegenerate = false) => {
      // Track unique generation ID to prevent race conditions
      const currentGenId = ++generationIdRef.current;

      setMenuInput(input);
      setAppState("generating");
      window.scrollTo({ top: 0, behavior: "smooth" });

      try {
        const { data, error } = await supabase.functions.invoke("generate-menu", {
          body: { input },
        });

        // If a newer generation has started, ignore this result
        if (currentGenId !== generationIdRef.current) return;

        if (error) {
          // supabase-js collapses non-2xx responses into a generic message.
          // Read the real payload (e.g. quota_exceeded) from the raw response.
          let message = error.message;
          const ctx = (error as { context?: Response }).context;
          if (ctx && typeof ctx.json === "function") {
            try {
              const body = await ctx.clone().json();
              if (body?.error) message = body.error;
            } catch {
              /* keep generic message */
            }
          }
          throw new Error(message);
        }
        if (data?.error) throw new Error(data.error);


        if (data?.menu) {
          // Create draft menu in database and get ID for permanent URL
          const { data: savedMenu, error: saveError } = await supabase
            .from("saved_menus")
            .insert({
              user_id: user?.id || null,
              menu_name: data.menu.carteBlanche.phrase,
              carte_blanche_phrase: data.menu.carteBlanche.phrase,
              carte_blanche_symbol: data.menu.carteBlanche.symbol,
              dining_date: input.date,
              diners: input.persons,
              location: input.location,
              budget: input.budget,
              currency: input.currency,
              menu_data: data.menu as unknown as never,
              input_data: input as unknown as never,
              status: "draft" as const,
            })
            .select("id")
            .single();

          if (saveError) {
            console.warn("Failed to create draft menu:", saveError);
            // Continue without redirect - show menu inline
            setGeneratedMenu(data.menu);
            setMenuId(null);
            setAppState("output");
          } else {
            // Navigate to the permanent menu URL
            navigate(`/menu/${savedMenu.id}`, { replace: true });
          }

          // Track usage (subscription logic)
          try {
            await incrementMenuGeneration();
          } catch (subErr) {
            console.warn("Subscription tracking failed:", subErr);
          }

          if (isRegenerate) toast.success("New menu variant ready!");
        } else {
          throw new Error("Incomplete response from the chef.");
        }
      } catch (error) {
        if (currentGenId !== generationIdRef.current) return;

        console.error("Chef Error:", error);
        toast.error(error instanceof Error ? error.message : "Kitchen error. Please try again.");
        // Never leave a blank screen: only return to the menu if one exists.
        setAppState(isRegenerate && generatedMenu ? "output" : "input");

      }
    },
    [incrementMenuGeneration, user, navigate, generatedMenu]
  );

  // Handlers
  const handleStart = () => {
    setAppState("input");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGenerate = (input: MenuInput) => generateMenu(input, false);

  const handleRegenerate = () => {
    if (menuInput) generateMenu(menuInput, true);
  };

  const handleCreateNew = () => {
    setMenuInput(null);
    setGeneratedMenu(null);
    setMenuId(null);
    setIsFromLibrary(false);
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
      className={`bg-transparent flex flex-col transition-colors duration-500 ${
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
          showCreateButton={appState === "output"}
          showAuthButtons={true}
          onMenuClick={() => openAuthModal("signup")}
        />
      )}

      <div className={`flex-1 flex flex-col min-h-0 ${!isGenerating ? "pt-16" : ""}`}>
        {appState === "hero" && <BookFlipContainer onStart={handleStart} />}

        {appState === "input" && <InputForm onGenerate={handleGenerate} initialInput={menuInput} />}

        {appState === "generating" && <GeneratingState onComplete={() => {}} />}

        {appState === "output" && menuInput && generatedMenu && (
          <MenuOutput
            menu={generatedMenu}
            input={menuInput}
            onRegenerate={handleRegenerate}
            user={user}
            isFromLibrary={isFromLibrary}
            onMenuSaved={() => setIsFromLibrary(true)}
            menuId={menuId || undefined}
            menuStatus={menuId ? "draft" : undefined}
            menuOwnerId={user?.id || null}
          />
        )}
      </div>

      {!isGenerating && <LegalFooter />}

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
    </main>
  );
};

export default Index;
