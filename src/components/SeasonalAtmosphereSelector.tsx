import { useState, useEffect } from "react";
import { Sparkles } from "lucide-react";
import { Label } from "@/components/ui/label";
import { getAtmosphereOptions, AtmosphereOption } from "@/data/cultural-events";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { SYMBOL_TOKENS } from "@/data/design-tokens/symbols";

interface SeasonalAtmosphereSelectorProps {
  date: string;
  value: string;
  onChange: (value: string, option?: AtmosphereOption) => void;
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
      if (value !== "standard" && !atmosphereOptions.find((o) => o.id === value)) {
        onChange("standard");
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
    return language === "zh" ? option.nameCn : option.name;
  };

  // Get localized motif name from symbol tokens
  const getLocalizedMotif = (motifId: string) => {
    const symbol = SYMBOL_TOKENS[motifId];
    if (!symbol) return motifId;
    return language === "zh" ? symbol.nameCn : symbol.name;
  };

  return (
    <div className="space-y-3">
      <Label className="flex items-center gap-2 text-charcoal">
        <Sparkles className="w-4 h-4 text-gold" />
        {t.atmosphere.seasonalAtmosphere}
        <span className="text-stone text-xs ml-1">{t.atmosphere.optional}</span>
      </Label>
      <p className="text-stone text-xs -mt-1">{t.atmosphere.nearFestival}</p>
      <TooltipProvider>
        <div className="flex flex-wrap gap-2">
          {/* Standard option */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={() => onChange("standard")}
                className={cn(
                  "px-3 py-1.5 text-sm rounded-full border transition-all",
                  value === "standard"
                    ? "bg-charcoal text-ivory border-charcoal"
                    : "bg-ivory text-charcoal border-stone/30 hover:border-gold",
                )}
              >
                {t.atmosphere.standard}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{t.atmosphere.standardDesc}</p>
            </TooltipContent>
          </Tooltip>

          {/* Atmosphere options */}
          {options.map((option) => (
            <Tooltip key={option.id}>
              <TooltipTrigger asChild>
                <button
                  onClick={() => onChange(option.id, option)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-full border transition-all flex items-center gap-2",
                    value === option.id
                      ? "bg-charcoal text-ivory border-charcoal"
                      : "bg-ivory text-charcoal border-stone/30 hover:border-gold",
                  )}
                  style={{
                    boxShadow: value === option.id ? `0 0 12px hsla(${option.colorAccent}, 0.4)` : "none",
                  }}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: `hsl(${option.colorAccent})` }} />
                  {getLocalizedName(option)}
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <p>
                  {t.atmosphere.inspiredBy} <span className="font-medium">{getLocalizedName(option)}</span>
                  {t.atmosphere.comma}
                  {t.atmosphere.featuring} <span className="font-medium">{getLocalizedMotif(option.motif)}</span> {t.atmosphere.motifsAnd}{" "}
                  <span
                    className="inline-block w-3 h-3 rounded-full align-middle mx-1"
                    style={{ backgroundColor: `hsl(${option.colorAccent})` }}
                  />
                  {t.atmosphere.accents}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {option.daysAway === 0 ? t.atmosphere.today : `${option.daysAway} ${t.atmosphere.daysAway}`}
                </p>
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
      </TooltipProvider>
    </div>
  );
}

// Re-export AtmosphereOption type for backwards compatibility
export type { AtmosphereOption };
