/**
 * Admin Authentication Guard
 *
 * ## Modification Guide
 * - **Authorization model**: Admin access is determined by the `user_roles` table
 *   via the `has_role('admin')` Postgres RPC. There is NO email-based check anymore.
 * - **Grant admin**: insert a row into `public.user_roles` (via migration) with
 *   `role = 'admin'` for the target `user_id`. The RPC will pick it up immediately.
 * - **Revoke admin**: delete the row from `public.user_roles`.
 * - **Change redirect**: edit the `to` prop on the unauthorized `<Navigate>` below.
 */

import { ReactNode, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

interface AdminAuthGuardProps {
  children: ReactNode;
}

type AdminCheckState = "checking" | "authorized" | "unauthorized";

export function AdminAuthGuard({ children }: AdminAuthGuardProps) {
  const { user, loading } = useAuth();
  const [state, setState] = useState<AdminCheckState>("checking");

  useEffect(() => {
    let cancelled = false;

    if (loading) return;

    if (!user) {
      setState("unauthorized");
      return;
    }

    setState("checking");

    (async () => {
      const { data, error } = await supabase.rpc("has_role", {
        check_role: "admin",
      });

      if (cancelled) return;

      if (error) {
        console.error("[AdminAuthGuard] has_role RPC failed", error);
        setState("unauthorized");
        return;
      }

      setState(data === true ? "authorized" : "unauthorized");
    })();

    return () => {
      cancelled = true;
    };
  }, [user, loading]);

  if (loading || state === "checking") {
    return (
      <div className="min-h-screen min-h-screen-dvh flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (state === "unauthorized") {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
