// App root
import * as Sentry from "@sentry/react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { Notification } from "@/components/ui/alert";
import { HelmetProvider } from "react-helmet-async";
import { AppAuraBackground } from "@/components/effects/AppAuraBackground";
import { BuildStamp } from "@/components/BuildStamp";

import Index from "./pages/Index";
import MenuView from "./pages/MenuView";
import MenuLibrary from "./pages/MenuLibrary";
import AccountSettings from "./pages/AccountSettings";
import AccountBilling from "./pages/AccountBilling";
import AccountPurchasedMenus from "./pages/AccountPurchasedMenus";
import CheckoutReturn from "./pages/CheckoutReturn";
import Pricing from "./pages/Pricing";
import LegalPage from "./pages/LegalPage";
import Support from "./pages/Support";
import NotFound from "./pages/NotFound";
import { Navigate } from "react-router-dom";

// Admin Pages
import { AdminAuthGuard } from "@/components/admin";
import MenuDishReview from "./pages/admin/toolkits/MenuDishReview";
import MenuFeedbackReview from "./pages/admin/toolkits/MenuFeedbackReview";
import Monetization from "./pages/admin/toolkits/Monetization";
import OptionsToolkit from "./pages/admin/toolkits/Options";
import PurchasesToolkit from "./pages/admin/toolkits/Purchases";
import ExportsToolkit from "./pages/admin/toolkits/Exports";

// QueryClient instance for react-query.
//
// ## Modification Guide
// Defaults below reduce unnecessary network traffic (no refetch on tab focus,
// 1-minute freshness window). Queries that MUST always be fresh — e.g. the
// subscription status check after returning from a Stripe redirect — should
// pass `staleTime: 0` at their individual `useQuery` call site with a comment
// explaining why.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000, // treat data as fresh for 1 minute
      gcTime: 300_000, // keep unused data in cache for 5 minutes
      retry: 2,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30_000),
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

const ErrorFallback = ({ resetError }: { resetError: () => void }) => {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen min-h-screen-dvh flex items-center justify-center p-6 text-center">
      <Notification
        variant="error"
        title={t.messages.somethingWentWrong}
        actions={
          <Button variant="outline" onClick={resetError}>
            {t.common.retry}
          </Button>
        }
      />
    </div>
  );
};

const App = () => (
  <>
    <BuildStamp />
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <Sentry.ErrorBoundary
            fallback={({ resetError }) => <ErrorFallback resetError={resetError} />}
          >
            <TooltipProvider>
              <AppAuraBackground />
              <Toaster />
              <Sonner />
              <BrowserRouter>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/menu/:menuId" element={<MenuView />} />
                  <Route path="/menu" element={<MenuLibrary />} />
                  <Route path="/user/menus" element={<Navigate to="/menu" replace />} />
                  <Route path="/account" element={<Navigate to="/account/settings" replace />} />
                  <Route path="/account/settings" element={<AccountSettings />} />
                  <Route path="/account/billing" element={<AccountBilling />} />
                  <Route path="/account/purchased-menus" element={<AccountPurchasedMenus />} />
                  <Route path="/checkout/return" element={<CheckoutReturn />} />
                  <Route path="/pricing" element={<Pricing />} />
                  <Route path="/legal/:type" element={<LegalPage />} />
                  <Route path="/support" element={<Support />} />

                  {/* Admin Routes - Protected */}
                  <Route
                    path="/admin/toolkits/monetization"
                    element={
                      <AdminAuthGuard>
                        <Monetization />
                      </AdminAuthGuard>
                    }
                  />
                  <Route
                    path="/admin/toolkits/options"
                    element={
                      <AdminAuthGuard>
                        <OptionsToolkit />
                      </AdminAuthGuard>
                    }
                  />
                  <Route
                    path="/admin/toolkits/purchases"
                    element={
                      <AdminAuthGuard>
                        <PurchasesToolkit />
                      </AdminAuthGuard>
                    }
                  />
                  <Route
                    path="/admin/toolkits/exports"
                    element={
                      <AdminAuthGuard>
                        <ExportsToolkit />
                      </AdminAuthGuard>
                    }
                  />
                  <Route
                    path="/admin/toolkits/menu-dish-review"
                    element={
                      <AdminAuthGuard>
                        <MenuDishReview />
                      </AdminAuthGuard>
                    }
                  />
                  <Route
                    path="/admin/toolkits/menu-feedback"
                    element={
                      <AdminAuthGuard>
                        <MenuFeedbackReview />
                      </AdminAuthGuard>
                    }
                  />
                  <Route
                    path="/admin"
                    element={<Navigate to="/admin/toolkits/menu-dish-review" replace />}
                  />
                  <Route
                    path="/admin/toolkits"
                    element={<Navigate to="/admin/toolkits/menu-dish-review" replace />}
                  />

                  <Route path="*" element={<NotFound />} />
                </Routes>
              </BrowserRouter>
            </TooltipProvider>
          </Sentry.ErrorBoundary>
        </LanguageProvider>
      </QueryClientProvider>
    </HelmetProvider>
  </>
);

export default App;
