import { useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { getAtmosphereOptions, getAtmosphereName, AtmosphereOption } from '@/data/lunisolarCalendar';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface SeasonalAtmosphereSelectorProps {
  date: string;
  value: string;
  onChange: (value: string, option?: AtmosphereOption) => void;
}

export function SeasonalAtmosphereSelector({ date, value, onChange }: SeasonalAtmosphereSelectorProps) {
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

  return (
    <div className="space-y-3">
      <Label className="flex items-center gap-2 text-charcoal">
        <Sparkles className="w-4 h-4 text-gold" />
        Seasonal Atmosphere
        <span className="text-stone text-xs ml-1">(optional)</span>
      </Label>
      <p className="text-stone text-xs -mt-1">
        Your date is near a traditional Chinese festival or solar term
      </p>
      <TooltipProvider>
        <div className="flex flex-wrap gap-2">
          {/* Standard option */}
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
                Standard
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Classic WhatEat aesthetic — neutral, minimalist, elegant</p>
            </TooltipContent>
          </Tooltip>

          {/* Atmosphere options */}
          {options.map((option) => (
            <Tooltip key={option.id}>
              <TooltipTrigger asChild>
                <button
                  onClick={() => onChange(option.id, option)}
                  className={cn(
                    "px-4 py-2 text-sm rounded-full border transition-all flex items-center gap-2",
                    value === option.id
                      ? "bg-charcoal text-ivory border-charcoal"
                      : "bg-ivory text-charcoal border-stone/30 hover:border-gold"
                  )}
                  style={{
                    boxShadow: value === option.id 
                      ? `0 0 12px hsla(${option.colorAccent}, 0.4)` 
                      : 'none'
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: `hsl(${option.colorAccent})` }}
                  />
                  {getAtmosphereName(option)}
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <p>
                  Inspired by <span className="font-medium">{option.name}</span> ({option.nameCn}), 
                  featuring <span className="font-medium">{option.motif}</span> motifs and{' '}
                  <span 
                    className="inline-block w-3 h-3 rounded-full align-middle mx-1"
                    style={{ backgroundColor: `hsl(${option.colorAccent})` }}
                  />
                  accents
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {option.daysAway === 0 ? 'Today!' : `${option.daysAway} days away`}
                </p>
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
      </TooltipProvider>
    </div>
  );
}
