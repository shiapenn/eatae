import { useState } from "react";
import { Download, Loader2, Lock, CheckCircle, Sparkles, X, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loadExternalScript } from '@/lib/loadExternalScript';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

declare global {
  interface Window {
    html2canvas?: (element: HTMLElement, options?: any) => Promise<HTMLCanvasElement>;
    jspdf?: { jsPDF: new (options: any) => any };
  }
}

interface MenuData {
  carteBlanche: {
    phrase: string;
    phraseCn?: string;
    symbol: string;
  };
  manifesto: string[];
  dishes: Array<{
    name: string;
    nameCn?: string;
    cost: number;
    intro: string;
  }>;
  totalCost: number;
}

interface InputData {
  location: string;
  date: string;
  currency: string;
  language: 'en' | 'cn' | 'bilingual';
}

interface SamplePdfDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  menu: MenuData;
  input: InputData;
  currencySymbol: string;
  sourceMenuId?: string;
}

export function SamplePdfDialog({ 
  open, 
  onOpenChange, 
  menu, 
  input, 
  currencySymbol,
  sourceMenuId 
}: SamplePdfDialogProps) {
  const { user, waitlistStatus, waitlistIntent, refetchWaitlistStatus } = useAuth();
  const [isExporting, setIsExporting] = useState(false);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');

  // Note: localStorage is only used to pre-fill email, NOT to show "already signed up" state
  // The "subscribed" state comes from the user's profile in the database
  const storageKey = 'waitlist_pdf';

  // Check if logged-in user has already subscribed to waitlist (from database, not localStorage)
  const isUserSubscribed = user && waitlistStatus === 'subscribed';
  const hasPdfIntent = waitlistIntent?.includes('pdf');

  if (!open) return null;

  const handleClose = () => onOpenChange(false);

  const updateUserWaitlistStatus = async (intent: string) => {
    if (!user) return;

    const currentIntent = waitlistIntent || [];
    const newIntent = currentIntent.includes(intent) ? currentIntent : [...currentIntent, intent];

    const { error } = await supabase
      .from('profiles')
      .update({
        waitlist_status: 'subscribed',
        waitlist_intent: newIntent,
        first_waitlist_submitted_at: waitlistStatus !== 'subscribed' ? new Date().toISOString() : undefined,
      })
      .eq('user_id', user.id);

    if (!error) {
      await refetchWaitlistStatus();
    }

    return error;
  };

  const handleDownloadSample = async () => {
    setIsExporting(true);

    try {
      const tempContainer = document.createElement('div');
      tempContainer.style.position = 'absolute';
      tempContainer.style.left = '-9999px';
      tempContainer.style.top = '0';
      document.body.appendChild(tempContainer);

      const root = document.createElement('div');
      tempContainer.appendChild(root);
      
      const isChinese = input.language === 'cn';
      const isBilingual = input.language === 'bilingual';
      
      const fontSerif = "'Cormorant Garamond', Georgia, serif";
      const fontSerifCn = "'Noto Serif SC', 'Songti SC', serif";
      
      const getFont = (text: string, preferChinese = false) => {
        if (isChinese || preferChinese) return fontSerifCn;
        const hasChinese = /[\u4e00-\u9fff]/.test(text);
        return hasChinese ? fontSerifCn : fontSerif;
      };
      
      // Use first dish only for sample
      const sampleDish = menu.dishes[0];
      const titleText = isChinese && menu.carteBlanche.phraseCn 
        ? menu.carteBlanche.phraseCn 
        : menu.carteBlanche.phrase;
      const titleFont = getFont(titleText, isChinese);
      const dishNameText = isChinese && sampleDish.nameCn ? sampleDish.nameCn : sampleDish.name;
      const dishNameFont = getFont(dishNameText, isChinese);
      
      // Sample template - Classic Ivory
      const bgGradient = 'linear-gradient(180deg, #faf8f5 0%, #f5f0e8 100%)';
      const textColor = '#2b2b2b';
      const accentColor = '#b8975b';
      const borderColor = 'rgba(43, 43, 43, 0.12)';
      
      // SECURITY NOTE: This uses innerHTML with AI-generated content only.
      // If user-editable menu fields are added in the future, sanitization is required.
      // Current data flow: AI response -> JSON parse -> display (no direct user input)
      root.innerHTML = `
        <div style="width: 794px; height: 1123px; background: ${bgGradient}; color: ${textColor}; padding: 60px; box-sizing: border-box; font-family: ${fontSerif}; position: relative;">
          <!-- Watermark -->
          <div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg); font-size: 48px; font-weight: 600; color: rgba(0,0,0,0.08); white-space: nowrap; pointer-events: none; z-index: 10;">
            SAMPLE \u2014 Full version requires Premium
          </div>
          
          <div style="height: 100%; display: flex; flex-direction: column; position: relative; z-index: 1;">
            <header style="text-align: center; margin-bottom: 48px;">
              <p style="color: ${accentColor}; font-size: 12px; letter-spacing: 0.3em; text-transform: uppercase; margin-bottom: 16px; margin-top: 0; font-family: ${fontSerif};">
                Carte Blanche
              </p>
              <h1 style="font-size: 36px; margin-bottom: 12px; font-weight: 500; line-height: 1.3; margin-top: 0; font-family: ${titleFont};">
                ${titleText}
              </h1>
              ${isBilingual && menu.carteBlanche.phraseCn ? `
                <p style="font-size: 24px; opacity: 0.7; margin-bottom: 12px; margin-top: 0; font-family: ${fontSerifCn};">${menu.carteBlanche.phraseCn}</p>
              ` : ''}
              <p style="font-size: 24px; color: ${accentColor}; margin: 0;">
                ${menu.carteBlanche.symbol}
              </p>
            </header>

            <div style="text-align: center; padding: 32px 0; margin-bottom: 48px; border-top: 1px solid ${borderColor}; border-bottom: 1px solid ${borderColor};">
              ${menu.manifesto.map((line, i) => `
                <p style="font-style: italic; font-size: 16px; opacity: 0.8; margin: 0 0 ${i < menu.manifesto.length - 1 ? '8px' : '0'} 0; font-family: ${getFont(line, isChinese)};">
                  ${line}
                </p>
              `).join('')}
            </div>

            <!-- Single dish only -->
            <div style="flex: 1;">
              <div style="padding-bottom: 24px; margin-bottom: 24px; border-bottom: 1px dotted rgba(43, 43, 43, 0.1);">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                  <div style="display: flex; align-items: flex-start; gap: 16px;">
                    <span style="font-size: 36px; opacity: 0.2; font-weight: 300; font-family: ${fontSerif};">
                      01
                    </span>
                    <div>
                      <h3 style="font-size: 22px; font-weight: 500; margin: 0; font-family: ${dishNameFont};">
                        ${dishNameText}
                      </h3>
                      ${isBilingual && sampleDish.nameCn ? `
                        <p style="font-size: 16px; opacity: 0.6; margin: 6px 0 0 0; font-family: ${fontSerifCn};">${sampleDish.nameCn}</p>
                      ` : ''}
                    </div>
                  </div>
                  <span style="font-size: 18px; color: ${accentColor}; font-family: ${fontSerif};">
                    ${currencySymbol}${sampleDish.cost}
                  </span>
                </div>
                <p style="font-size: 14px; opacity: 0.7; margin: 0 0 0 52px; line-height: 1.6; font-family: ${getFont(sampleDish.intro, isChinese)};">
                  ${sampleDish.intro}
                </p>
              </div>
              
              <!-- Locked dishes indicator -->
              <div style="text-align: center; padding: 40px 20px; background: rgba(0,0,0,0.02); border-radius: 8px; border: 1px dashed ${borderColor};">
                <p style="font-size: 14px; color: ${accentColor}; margin: 0 0 8px 0;">
                  &#x1F512; ${menu.dishes.length - 1} more dishes in full version
                </p>
                <p style="font-size: 12px; opacity: 0.5; margin: 0;">
                  Upgrade to Premium for complete menu with cost breakdown & chef's notes
                </p>
              </div>
            </div>

            <footer style="margin-top: auto; padding-top: 24px; border-top: 1px solid ${borderColor};">
              <p style="text-align: center; font-size: 12px; opacity: 0.5; margin: 0; font-family: ${fontSerif};">
                Sample Preview \u2022 Generated by WhatEat \u2022 ${input.location}
              </p>
            </footer>
          </div>
        </div>
      `;

      await document.fonts.ready;
      await new Promise(resolve => setTimeout(resolve, 100));

      await Promise.all([
        loadExternalScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'),
        loadExternalScript('https://cdn.jsdelivr.net/npm/jspdf@3.0.4/dist/jspdf.umd.min.js'),
      ]);

      if (!window.html2canvas || !window.jspdf?.jsPDF) {
        throw new Error('PDF export libraries failed to load');
      }

      const canvas = await window.html2canvas(root.firstElementChild as HTMLElement, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: null,
        width: 794,
        height: 1123,
      });

      document.body.removeChild(tempContainer);

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new window.jspdf.jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'MEDIUM');
      
      const filename = 'WhatEat_Sample_Menu.pdf';
      pdf.save(filename);

      toast.success('Sample PDF downloaded!');
    } catch (error) {
      console.error('Sample PDF export failed:', error);
      toast.error('Failed to export PDF');
    } finally {
      setIsExporting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      toast.error('Please enter your email');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      toast.error('Please enter a valid email');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from('waitlist_signups')
        .insert({
          email: normalizedEmail,
          feature: 'pdf',
          source_page: 'sample_pdf',
          source_menu_id: sourceMenuId || null,
        } as any);

      if (error) {
        if (error.code === '23505') {
          setSubmitted(true);
          setSubmittedEmail(normalizedEmail);
          localStorage.setItem(storageKey, normalizedEmail);
          
          // Update user profile if logged in
          if (user) {
            await updateUserWaitlistStatus('pdf');
          }
          
          toast.success("You're already on the list!");
          return;
        }
        throw error;
      }

      setSubmitted(true);
      setSubmittedEmail(normalizedEmail);
      localStorage.setItem(storageKey, normalizedEmail);

      // Update user profile if logged in
      if (user) {
        await updateUserWaitlistStatus('pdf');
      }

      toast.success("You're on the list! We'll notify you when it's ready.");
    } catch (error) {
      console.error('Error signing up for waitlist:', error);
      toast.error('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Render subscribed state for logged-in users
  const renderSubscribedState = () => (
    <div className="text-center py-3">
      <div className="flex items-center justify-center gap-2 text-green-600 mb-2">
        <CheckCircle className="w-5 h-5" />
        <span className="font-medium">You're on the list!</span>
      </div>
      <p className="text-sm text-stone">
        Full access coming soon.
      </p>
      {hasPdfIntent && (
        <p className="text-xs text-gold mt-1">
          {'\u2728'} Early access to full PDF exports guaranteed.
        </p>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-charcoal/70 backdrop-blur-sm"
        onClick={handleClose}
      />
      
      {/* Modal */}
      <div className="relative bg-ivory rounded-xl shadow-2xl w-full max-w-md max-h-[92vh] overflow-hidden animate-fade-up flex flex-col">
        {/* Header */}
        <div className="sticky top-0 bg-ivory border-b border-stone/10 px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-3 z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gold/10 rounded-full flex items-center justify-center flex-shrink-0">
              <FileText className="w-5 h-5 text-gold" />
            </div>
            <div>
              <h2 className="text-lg font-serif text-charcoal">Sample PDF Preview</h2>
              <p className="text-xs text-stone">Download a preview with 1 dish</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 text-stone hover:text-charcoal transition-colors rounded-full hover:bg-stone/10 flex-shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto flex-1 overscroll-contain">
          <div className="p-4 sm:p-6 space-y-4">
            {/* What's included - Compact */}
            <div className="bg-stone/5 rounded-lg p-3 sm:p-4">
              <p className="text-xs font-medium text-charcoal mb-2">Sample includes:</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <span className="text-green-600">{'\u2713'} Carte Blanche</span>
                <span className="text-green-600">{'\u2713'} Manifesto</span>
                <span className="text-green-600">{'\u2713'} 1 dish preview</span>
                <span className="text-stone/60">{'\u2717'} Full dishes ({menu.dishes.length})</span>
                <span className="text-stone/60">{'\u2717'} Cost breakdown</span>
                <span className="text-stone/60">{'\u2717'} Chef's Notes</span>
              </div>
            </div>

            {/* Download Sample Button */}
            <Button 
              variant="outline" 
              size="lg" 
              className="w-full h-11 border-stone/20 hover:border-gold gap-2"
              onClick={handleDownloadSample}
              disabled={isExporting}
            >
              {isExporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Download Sample PDF
            </Button>

            {/* Full PDF Upsell - Compact */}
            <div className={cn(
              "rounded-lg p-3 sm:p-4 border-t border-stone/10 pt-4",
              isUserSubscribed ? "bg-green-50 border border-green-200" : "bg-gold/5 border border-gold/20"
            )}>
              {isUserSubscribed ? (
                renderSubscribedState()
              ) : (
                <>
                  <div className="text-center mb-3">
                    <p className="text-sm text-charcoal font-medium">
                      Want the full PDF?
                    </p>
                    <p className="text-xs text-stone mt-0.5">
                      All dishes, cost breakdown, and elegant templates.
                    </p>
                  </div>

                  {/* Pricing - Horizontal */}
                  <div className="flex items-center justify-center gap-4 text-sm mb-3">
                    <span className="text-charcoal font-medium">
                      <Sparkles className="w-3.5 h-3.5 inline mr-1 text-gold" />
                      $5/mo
                    </span>
                    <span className="text-stone text-xs">
                      First 100 free for life
                    </span>
                  </div>

                  {submitted ? (
                    <div className="text-center py-2">
                      <div className="flex items-center justify-center gap-2 text-green-600 mb-1">
                        <CheckCircle className="w-5 h-5" />
                        <span className="font-medium text-sm">You're on the list!</span>
                      </div>
                      <p className="text-xs text-stone">
                        Added <span className="font-medium text-charcoal">{submittedEmail}</span> to waitlist.
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
                      <Input
                        type="email"
                        placeholder="your@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="flex-1 h-10 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20 text-sm"
                        disabled={loading}
                        autoComplete="email"
                      />
                      <Button 
                        type="submit" 
                        variant="hero"
                        className="h-10 px-4 text-sm" 
                        disabled={loading}
                      >
                        {loading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 mr-1.5" />
                            Reserve
                          </>
                        )}
                      </Button>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-ivory border-t border-stone/10 px-4 sm:px-6 py-3">
          <Button 
            variant="outline" 
            onClick={handleClose} 
            className="w-full h-10 border-stone/20 hover:border-gold text-sm"
          >
            Continue to Menu
          </Button>
        </div>
      </div>
    </div>
  );
}
