// check-email-status: account status for the sign-in/sign-up email step.
// ## Modification Guide: all logic lives in ../_shared/auth/email-status.ts (runtime-independent,
// unit-tested); this file only wires the service-role client. Called signed out, so
// verify_jwt is false and the origin allowlist plus atomic counters gate access.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { handleEmailStatus } from "../_shared/auth/email-status.ts";

const client = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } }
);

serve((req) => handleEmailStatus(req, { rpc: (name, args) => client.rpc(name, args) }));
