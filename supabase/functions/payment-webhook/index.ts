// Payment Webhook Edge Function (Spike A - P0-WP03)
// Entry point for Supabase Edge Functions runtime.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { handleWebhookRequest } from "./handler.ts";

serve(handleWebhookRequest);
