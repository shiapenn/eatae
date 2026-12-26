import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleSubmitFeedback } from "./handler.ts";
import { sendFeedbackEmail } from "./resend.ts";

serve((req: Request) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey =
    Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  const supabaseServiceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const feedbackFrom = Deno.env.get("FEEDBACK_NOTIFY_FROM");
  const feedbackTo = Deno.env.get("FEEDBACK_NOTIFY_TO");

  const userClient = (authHeader: string) => {
    if (!supabaseUrl || !supabaseAnonKey) throw new Error("Missing Supabase configuration");
    return createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });
  };

  const serviceClient = () => {
    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error("Missing Supabase service configuration");
    }
    return createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false },
    });
  };

  return handleSubmitFeedback(req, {
    authenticate: async (authHeader) => {
      const supabase = userClient(authHeader);
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) return null;
      return { id: user.id, email: user.email };
    },
    checkRateLimit: (args) => serviceClient().rpc("check_rate_limit", args),
    insertFeedback: async (row) => {
      const supabase = serviceClient();
      return await supabase.from("feedback").insert(row);
    },
    notify: async (feedback) => {
      await sendFeedbackEmail(feedback, {
        apiKey: resendApiKey,
        from: feedbackFrom,
        to: feedbackTo,
      });
    },
  });
});
