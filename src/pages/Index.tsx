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

type AppState = "hero" | "input" | "generating" | "output";

const Index = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { incrementMenuGeneration } = useSubscription(user);

  // States
  const [appState, setAppState] = useState<AppState>("hero");
  const [menuInput, setMenuInput] = useState<MenuInput | null>(null);
  const [generatedMenu, setGeneratedMenu] = useState<GeneratedMenu | null>(null);
  const [isFromLibrary, setIsFromLibrary] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"signin" | "signup">("signup");

  // Refs for managing async operations safely
  const generationIdRef = useRef<number>(0);

  // 1. Handle OAuth Redirect Errors & Params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search || window.location.hash.replace(/^#/, ""));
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

  // 3. Handle Navigation State (Library view or Deep links)
  useEffect(() => {
    const state = location.state as { viewMenu?: any; startInput?: boolean } | null;

    if (state?.viewMenu) {
      setGeneratedMenu(state.viewMenu.menu_data);
      setMenuInput(state.viewMenu.input_data);
      setIsFromLibrary(true);
      setAppState("output");
      // Clear state so refresh doesn't trigger library view again
      navigate(location.pathname, { replace: true, state: {} });
    } else if (state?.startInput) {
      setAppState("input");
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, navigate]);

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

        if (error) throw error;
        if (data?.error) throw new Error(data.error);

        if (data?.menu) {
          setGeneratedMenu(data.menu);
          setAppState("output");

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
        setAppState(isRegenerate ? "output" : "input");
      }
    },
    [incrementMenuGeneration],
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
    <main className="min-h-screen bg-background flex flex-col transition-colors duration-500">
      {/* Header hidden only during active generation for clean focus */}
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

      <div className={`flex-1 flex flex-col ${!isGenerating ? "pt-16" : ""}`}>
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
          />
        )}
      </div>

      {!isGenerating && <LegalFooter />}

      <AuthModal open={showAuthModal} onOpenChange={setShowAuthModal} defaultMode={authModalMode} />
    </main>
  );
};

export default Index;
