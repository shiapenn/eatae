// Refund Policy Link Component
// Displays a link to the refund policy with contextual messaging

import { Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/i18n/LanguageContext';

interface RefundPolicyLinkProps {
  className?: string;
  variant?: 'default' | 'checkout';
}

export function RefundPolicyLink({ 
  className,
  variant = 'default' 
}: RefundPolicyLinkProps) {
  const { t } = useLanguage();
  
  if (variant === 'checkout') {
    return (
      <div className={cn(
        "flex items-start gap-2 p-3 rounded-lg bg-muted/50 text-sm",
        className
      )}>
        <Info className="w-4 h-4 text-stone flex-shrink-0 mt-0.5" />
        <div className="text-stone">
          <span>{t.pricing.questionsAboutBilling || "Questions about billing?"} </span>
          <Link 
            to="/legal?doc=refund" 
            className="text-gold hover:text-gold/80 underline underline-offset-2"
          >
            {t.pricing.view30DayRefundPolicy || "View our 30-day refund policy"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <Link 
      to="/legal?doc=refund" 
      className={cn(
        "text-sm text-stone hover:text-charcoal transition-colors underline underline-offset-2",
        className
      )}
    >
      {t.pricing.refundPolicy || "30-day refund policy"}
    </Link>
  );
}
