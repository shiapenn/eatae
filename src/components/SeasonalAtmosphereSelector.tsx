import { useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { getAtmosphereOptions, getAtmosphereName, AtmosphereOption } from '@/data/lunisolarCalendar';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/i18n/LanguageContext';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AtmosphereMotifs } from '@/components/atmosphere/MotifLibrary';

interface SeasonalAtmosphereSelectorProps {
  date: string;
  value: string;
  onChange: (value: string, option?: AtmosphereOption) => void;
}

// Map motif names to symbol components
const motifToSymbol: Record<string, keyof typeof AtmosphereMotifs> = {
  'red lantern': 'lantern',
  'paper lantern': 'lantern',
  'lantern': 'lantern',
  'plum blossom': 'plum-blossom',
  'cherry blossom': 'plum-blossom',
  'willow branch': 'willow',
  'green willow': 'willow',
  'full moon': 'moon',
  'moon': 'moon',
  'dragon boat': 'dragon',
  'dragon': 'dragon',
  'lotus': 'lotus',
  'lotus lamp': 'lotus',
  'bamboo': 'bamboo',
  'cloud': 'cloud',
  'wave': 'wave',
  'firecracker': 'firecracker',
};

function getSymbolForMotif(motif: string): keyof typeof AtmosphereMotifs | null {
  const lowerMotif = motif.toLowerCase();
  for (const [key, value] of Object.entries(motifToSymbol)) {
    if (lowerMotif.includes(key)) {
      return value;
    }
  }
  return null;
}

export function SeasonalAtmosphereSelector({ date, value, onChange }: SeasonalAtmosphereSelectorProps) {
  const { t, language } = useLanguage();
  const [options, setOptions] = useState<AtmosphereOption[]>([]);

  useEffect(() => {
    if (date) {
      const selectedDate = new Date(date);
      const atmosphereOptions = getAtmosphereOptions(selectedDate);
      setOptions(atmosphereOptions);
      
      // If current selection is not available, reset to standard
      if (value !== 'standard' && !atmosphereOptions.find(o => o.id === value)) {
        onChange('standard');
      }
    } else {
      setOptions([]);
    }
  }, [date]);

  // Don't render if no seasonal options are available
  if (options.length === 0) {
    return null;
  }

  const getLocalizedName = (option: AtmosphereOption) => {
    return language === 'zh' ? option.nameCn : option.name;
  };

  return (
    <div className="space-y-3">
      <Label className="flex items-center gap-2 text-charcoal">
        <Sparkles className="w-4 h-4 text-gold" />
        {t.atmosphere.seasonalAtmosphere}
        <span className="text-stone text-xs ml-1">{t.atmosphere.optional}</span>
      </Label>
      <p className="text-stone text-xs -mt-1">
        {t.atmosphere.nearFestival}
      </p>
      <TooltipProvider>
        <div className="flex flex-wrap gap-2">
          {/* Standard option - kept simple */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={() => onChange('standard')}
                className={cn(
                  "px-4 py-2 text-sm rounded-full border transition-all",
                  value === 'standard'
                    ? "bg-charcoal text-ivory border-charcoal"
                    : "bg-ivory text-charcoal border-stone/30 hover:border-gold"
                )}
              >
                {t.atmosphere.standard}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{t.atmosphere.standardDesc}</p>
            </TooltipContent>
          </Tooltip>

          {/* Atmosphere options with enhanced previews */}
          {options.map((option) => {
            const hasVisualIdentity = !!option.visualIdentity;
            const hasWebMotion = hasVisualIdentity && !!option.visualIdentity?.webMotion;
            const symbolKey = getSymbolForMotif(option.motif);
            const SymbolComponent = symbolKey ? AtmosphereMotifs[symbolKey] : null;
            
            return (
              <Tooltip key={option.id}>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => onChange(option.id, option)}
                    className={cn(
                      "px-4 py-2 text-sm rounded-full border transition-all flex items-center gap-2 relative",
                      value === option.id
                        ? "bg-charcoal text-ivory border-charcoal"
                        : "bg-ivory text-charcoal border-stone/30 hover:border-gold"
                    )}
                    style={{
                      boxShadow: value === option.id 
                        ? `0 0 12px hsla(${option.colorAccent}, 0.4)` 
                        : 'none',
                      background: value !== option.id 
                        ? `linear-gradient(135deg, hsl(${option.colorAccent.split(' ')[0]} ${Math.min(parseFloat(option.colorAccent.split(' ')[1]) || 20, 15)}% 98%) 0%, rgba(255,255,255,1) 100%)`
                        : undefined
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: `hsl(${option.colorAccent})` }}
                    />
                    {getLocalizedName(option)}
                    {/* Web motion badge */}
                    {hasWebMotion && (
                      <Sparkles 
                        className="w-3 h-3 absolute -top-1 -right-1" 
                        style={{ color: `hsl(${option.colorAccent})` }}
                      />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  <div className="flex items-start gap-3">
                    {/* Symbol preview for atmospheres with visual identity */}
                    {SymbolComponent && (
                      <div 
                        className="flex-shrink-0"
                        style={{ color: `hsl(${option.colorAccent})` }}
                      >
                        <SymbolComponent size={32} style="filled" />
                      </div>
                    )}
                    <div>
                      <p>
                        {t.atmosphere.inspiredBy} <span className="font-medium">{option.name}</span> ({option.nameCn}), 
                        {t.atmosphere.featuring} <span className="font-medium">{option.motif}</span> {t.atmosphere.motifsAnd}{' '}
                        <span 
                          className="inline-block w-3 h-3 rounded-full align-middle mx-1"
                          style={{ backgroundColor: `hsl(${option.colorAccent})` }}
                        />
                        {t.atmosphere.accents}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {option.daysAway === 0 ? t.atmosphere.today : `${option.daysAway} ${t.atmosphere.daysAway}`}
                      </p>
                      {hasWebMotion && (
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          Animated preview available
                        </p>
                      )}
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </TooltipProvider>
    </div>
  );
}
