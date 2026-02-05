 import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
 import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
 
 const corsHeaders = {
   "Access-Control-Allow-Origin": "*",
   "Access-Control-Allow-Headers":
     "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
 };
 
 interface FeedbackRequest {
   category: "bug" | "suggestion" | "other";
   message: string;
   currentUrl: string;
   browserInfo: string;
   deviceInfo: string;
 }
 
 interface GeoLocation {
   city?: string;
   country?: string;
 }
 
 async function getLocationFromIP(ip: string): Promise<GeoLocation> {
   try {
     // Use ip-api.com free service for geolocation
     const response = await fetch(`http://ip-api.com/json/${ip}?fields=city,country`);
     if (response.ok) {
       const data = await response.json();
       return {
         city: data.city || undefined,
         country: data.country || undefined,
       };
     }
   } catch (error) {
     console.error("Failed to get location from IP:", error);
   }
   return {};
 }
 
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
   // For now, we'll log the feedback and it can be reviewed in the database
   // To enable email notifications, add RESEND_API_KEY secret and uncomment below
   
   console.log("📧 New Feedback Received:", JSON.stringify(feedback, null, 2));
   
   // TODO: Uncomment when RESEND_API_KEY is configured
   /*
   const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
   if (!RESEND_API_KEY) {
     console.warn("RESEND_API_KEY not configured, skipping email notification");
     return;
   }
 
   const { Resend } = await import("npm:resend@2.0.0");
   const resend = new Resend(RESEND_API_KEY);
 
   const categoryEmoji = feedback.category === "bug" ? "🪲" : feedback.category === "suggestion" ? "✨" : "💬";
   
   await resend.emails.send({
     from: "WhatEat Feedback <noreply@whateat.xyz>",
     to: ["info@whateat.xyz"],
     subject: `${categoryEmoji} New ${feedback.category} feedback from ${feedback.userEmail}`,
     html: `
       <h2>New Feedback Received</h2>
       <p><strong>Category:</strong> ${categoryEmoji} ${feedback.category}</p>
       <p><strong>From:</strong> ${feedback.userEmail}</p>
       <p><strong>Message:</strong></p>
       <blockquote style="border-left: 3px solid #ccc; padding-left: 10px; margin-left: 0;">
         ${feedback.message}
       </blockquote>
       <hr>
       <h3>Metadata</h3>
       <ul>
         <li><strong>URL:</strong> ${feedback.currentUrl}</li>
         <li><strong>Browser:</strong> ${feedback.browserInfo}</li>
         <li><strong>Device:</strong> ${feedback.deviceInfo}</li>
         <li><strong>Location:</strong> ${feedback.locationCity || "Unknown"}, ${feedback.locationCountry || "Unknown"}</li>
         <li><strong>Submitted:</strong> ${feedback.createdAt}</li>
       </ul>
     `,
   });
   */
 }
 
 const handler = async (req: Request): Promise<Response> => {
   // Handle CORS preflight
   if (req.method === "OPTIONS") {
     return new Response(null, { headers: corsHeaders });
   }
 
   try {
     // Get authorization header
     const authHeader = req.headers.get("Authorization");
     if (!authHeader) {
       return new Response(
         JSON.stringify({ error: "Authorization required" }),
         { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
       );
     }
 
     // Create Supabase client with user's auth
     const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
     const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
     const supabase = createClient(supabaseUrl, supabaseAnonKey, {
       global: { headers: { Authorization: authHeader } },
     });
 
     // Get user from auth header
     const { data: { user }, error: authError } = await supabase.auth.getUser();
     if (authError || !user) {
       return new Response(
         JSON.stringify({ error: "Invalid authentication" }),
         { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
       );
     }
 
     // Parse request body
     const body: FeedbackRequest = await req.json();
     const { category, message, currentUrl, browserInfo, deviceInfo } = body;
 
     // Validate required fields
     if (!category || !message) {
       return new Response(
         JSON.stringify({ error: "Category and message are required" }),
         { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
       );
     }
 
     // Validate category
     if (!["bug", "suggestion", "other"].includes(category)) {
       return new Response(
         JSON.stringify({ error: "Invalid category" }),
         { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
       );
     }
 
     // Get IP for geolocation
     const clientIP = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || 
                      req.headers.get("x-real-ip") || 
                      "unknown";
     
     const location = await getLocationFromIP(clientIP);
 
     // Insert feedback into database
     const { error: insertError } = await supabase
       .from("feedback")
       .insert({
         user_id: user.id,
         user_email: user.email || "",
         category,
         message: message.trim(),
         current_url: currentUrl || null,
         browser_info: browserInfo || null,
         device_info: deviceInfo || null,
         location_city: location.city || null,
         location_country: location.country || null,
       });
 
     if (insertError) {
       console.error("Failed to insert feedback:", insertError);
       return new Response(
         JSON.stringify({ error: "Failed to save feedback" }),
         { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
       );
     }
 
     // Send email notification (async, don't wait)
     sendEmailNotification({
       category,
       message: message.trim(),
       userEmail: user.email || "",
       currentUrl: currentUrl || "",
       browserInfo: browserInfo || "",
       deviceInfo: deviceInfo || "",
       locationCity: location.city || null,
       locationCountry: location.country || null,
       createdAt: new Date().toISOString(),
     }).catch(console.error);
 
     return new Response(
       JSON.stringify({ success: true }),
       { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
     );
   } catch (error) {
     console.error("Error in submit-feedback:", error);
     return new Response(
       JSON.stringify({ error: "Internal server error" }),
       { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
     );
   }
 };
 
 serve(handler);