import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleSubmitFeedback } from "./handler.ts";

async function sendEmailNotification(feedback: {
  category: string;
  message: string;
  userEmail: string;
  currentUrl: string;
  browserInfo: string;
  deviceInfo: string;
  locationCity: string | null;
  locationCountry: string | null;
  createdAt: string;
}): Promise<void> {
  // Note: Email sending requires RESEND_API_KEY to be configured
  console.log("New feedback received", { category: feedback.category });
}

serve((req: Request) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey =
    Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";

  const clientFor = (authHeader: string) => {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error("Missing Supabase configuration");
    return createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
  };

  return handleSubmitFeedback(req, {
    authenticate: async (authHeader) => {
      const supabase = clientFor(authHeader);
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) return null;
      return { id: user.id, email: user.email };
    },
    insertFeedback: async (authHeader, row) => {
      const supabase = clientFor(authHeader);
      return await supabase.from("feedback").insert(row);
    },
    notify: sendEmailNotification,
  });
});
