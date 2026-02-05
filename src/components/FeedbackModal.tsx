 /**
  * ## Modification Guide
  * 1. Design Tweak: Update styles via Tailwind classes, colors from design tokens
  * 2. Logic Swap: Modify the submitFeedback function or edge function endpoint
  * 3. Data Source: Edge function at supabase/functions/submit-feedback/index.ts
  */
 
 import { useState } from "react";
 import { MessageSquare, Bug, Sparkles, CheckCircle } from "lucide-react";
 import { useLanguage } from "@/i18n/LanguageContext";
 import { supabase } from "@/integrations/supabase/client";
 import { toast } from "sonner";
 import {
   Dialog,
   DialogContent,
   DialogHeader,
   DialogTitle,
 } from "@/components/ui/dialog";
 import { Button } from "@/components/ui/button";
 import { Textarea } from "@/components/ui/textarea";
 import { cn } from "@/lib/utils";
 
 type FeedbackCategory = "bug" | "suggestion" | "other";
 
 interface FeedbackModalProps {
   open: boolean;
   onOpenChange: (open: boolean) => void;
 }
 
 export function FeedbackModal({ open, onOpenChange }: FeedbackModalProps) {
   const { t } = useLanguage();
   const [category, setCategory] = useState<FeedbackCategory>("suggestion");
   const [message, setMessage] = useState("");
   const [isSubmitting, setIsSubmitting] = useState(false);
   const [isSuccess, setIsSuccess] = useState(false);
 
   const categories: { value: FeedbackCategory; label: string; icon: React.ReactNode }[] = [
     { value: "bug", label: t.feedback.bug, icon: <Bug className="w-4 h-4" /> },
     { value: "suggestion", label: t.feedback.suggestion, icon: <Sparkles className="w-4 h-4" /> },
     { value: "other", label: t.feedback.other, icon: <MessageSquare className="w-4 h-4" /> },
   ];
 
   const getBrowserInfo = (): string => {
     const ua = navigator.userAgent;
     let browser = "Unknown";
     
     if (ua.includes("Firefox")) browser = "Firefox";
     else if (ua.includes("Chrome")) browser = "Chrome";
     else if (ua.includes("Safari")) browser = "Safari";
     else if (ua.includes("Edge")) browser = "Edge";
     else if (ua.includes("Opera")) browser = "Opera";
     
     return `${browser} on ${navigator.platform}`;
   };
 
   const getDeviceInfo = (): string => {
     const width = window.screen.width;
     const height = window.screen.height;
     const isMobile = /Mobi|Android/i.test(navigator.userAgent);
     return `${isMobile ? "Mobile" : "Desktop"} (${width}x${height})`;
   };
 
   const handleSubmit = async () => {
     if (!message.trim()) {
       toast.error(t.feedback.pleaseEnterMessage);
       return;
     }
 
     setIsSubmitting(true);
 
     try {
       const { data: { session } } = await supabase.auth.getSession();
       
       if (!session) {
         toast.error(t.messages.somethingWentWrong);
         return;
       }
 
       const response = await supabase.functions.invoke("submit-feedback", {
         body: {
           category,
           message: message.trim(),
           currentUrl: window.location.href,
           browserInfo: getBrowserInfo(),
           deviceInfo: getDeviceInfo(),
         },
       });
 
       if (response.error) {
         throw new Error(response.error.message);
       }
 
       setIsSuccess(true);
     } catch (error) {
       console.error("Failed to submit feedback:", error);
       toast.error(t.messages.somethingWentWrong);
     } finally {
       setIsSubmitting(false);
     }
   };
 
   const handleClose = () => {
     onOpenChange(false);
     // Reset state after animation
     setTimeout(() => {
       setCategory("suggestion");
       setMessage("");
       setIsSuccess(false);
     }, 200);
   };
 
   return (
     <Dialog open={open} onOpenChange={handleClose}>
       <DialogContent className="sm:max-w-md">
         {isSuccess ? (
           <div className="flex flex-col items-center justify-center py-8 text-center">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
              <CheckCircle className="w-8 h-8 text-primary" />
             </div>
             <h3 className="text-xl font-serif font-semibold text-charcoal mb-2">
               {t.feedback.messageSent}
             </h3>
             <p className="text-stone text-sm max-w-xs">
               {t.feedback.thankYou}
             </p>
             <Button
               variant="outline"
               onClick={handleClose}
               className="mt-6"
             >
               {t.feedback.close}
             </Button>
           </div>
         ) : (
           <>
             <DialogHeader>
               <DialogTitle className="font-serif text-xl text-charcoal">
                 {t.feedback.helpUsImprove}
               </DialogTitle>
             </DialogHeader>
 
             <div className="space-y-4 mt-2">
               {/* Category Selector */}
               <div className="flex gap-2">
                 {categories.map((cat) => (
                   <button
                     key={cat.value}
                     onClick={() => setCategory(cat.value)}
                     className={cn(
                       "flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
                       category === cat.value
                         ? "bg-gold/10 text-gold border-2 border-gold"
                         : "bg-muted text-stone border-2 border-transparent hover:border-stone/20"
                     )}
                   >
                     {cat.icon}
                     <span className="hidden sm:inline">{cat.label}</span>
                   </button>
                 ))}
               </div>
 
               {/* Message Input */}
               <Textarea
                 value={message}
                 onChange={(e) => setMessage(e.target.value)}
                 placeholder={t.feedback.placeholder}
                 className="min-h-[120px] resize-none"
                 maxLength={2000}
               />
 
               {/* Submit Button */}
               <Button
                 onClick={handleSubmit}
                 disabled={isSubmitting || !message.trim()}
                 className="w-full bg-charcoal hover:bg-charcoal/90 text-cream"
               >
                 {isSubmitting ? t.feedback.sending : t.feedback.sendFeedback}
               </Button>
             </div>
           </>
         )}
       </DialogContent>
     </Dialog>
   );
 }