import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Loader2, X, Navigation, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  detectSupportedCurrencyFromLocation,
  getCurrencyForCountry,
  LocationSuggestion,
  searchLocationSuggestions,
} from '@/lib/locationCurrency';
import { useLanguage } from '@/i18n/LanguageContext';

interface LocationInputProps {
  value: string;
  onChange: (value: string) => void;
  onCurrencyDetected?: (currency: string) => void;
}

const DEFAULT_SUGGESTIONS: LocationSuggestion[] = [
  { label: 'Sydney, Australia' },
  { label: 'Melbourne, Australia' },
  { label: 'Shanghai, China' },
  { label: 'Beijing, China' },
  { label: 'Hong Kong' },
  { label: 'Singapore' },
  { label: 'New York, USA' },
  { label: 'London, UK' },
];

export function LocationInput({ value, onChange, onCurrencyDetected }: LocationInputProps) {
  const { t, language } = useLanguage();
  const [showPermissionDialog, setShowPermissionDialog] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>(DEFAULT_SUGGESTIONS);
  const [isSearching, setIsSearching] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    const hasAskedLocation = sessionStorage.getItem('whateat-location-asked');
    if (!hasAskedLocation && !value) {
      setShowPermissionDialog(true);
    }
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const normalized = useMemo(() => value.trim(), [value]);

  useEffect(() => {
    if (!showSuggestions) return;

    if (debounceRef.current) window.clearTimeout(debounceRef.current);

    const q = normalized;
    if (!q) {
      setSuggestions(DEFAULT_SUGGESTIONS);
      return;
    }

    // Debounced global search via Nominatim.
    debounceRef.current = window.setTimeout(async () => {
      try {
        searchAbortRef.current?.abort();
        const controller = new AbortController();
        searchAbortRef.current = controller;

        setIsSearching(true);
        const results = await searchLocationSuggestions(q, { limit: 6, signal: controller.signal, language });
        setSuggestions(results.length ? results : DEFAULT_SUGGESTIONS);
      } catch {
        setSuggestions(DEFAULT_SUGGESTIONS);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [normalized, showSuggestions]);

  const handleGeolocation = async () => {
    setShowPermissionDialog(false);
    sessionStorage.setItem('whateat-location-asked', 'true');
    setIsLocating(true);

    if (!navigator.geolocation) {
      setIsLocating(false);
      return;
    }

    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 300000,
        });
      });

      const { latitude, longitude } = position.coords;

      // Use app language for reverse geocoding
      const acceptLanguage = language === 'zh' ? 'zh-CN' : 'en';
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`,
        { headers: { 'Accept-Language': acceptLanguage } }
      );

      if (!response.ok) return;

      const data = await response.json();
      const city = data.address?.city || data.address?.town || data.address?.village || data.address?.county;
      const country = data.address?.country;
      const countryCode = data.address?.country_code ? String(data.address.country_code).toUpperCase() : undefined;

      if (!city) return;

      const locationString = country ? `${city}, ${country}` : city;
      onChange(locationString);

      if (onCurrencyDetected) {
        const currency = await getCurrencyForCountry({ countryCode, countryName: country });
        if (currency) onCurrencyDetected(currency);
      }
    } catch {
      // ignore; user can enter manually
    } finally {
      setIsLocating(false);
    }
  };

  const handleDeclineGeolocation = () => {
    setShowPermissionDialog(false);
    sessionStorage.setItem('whateat-location-asked', 'true');
    inputRef.current?.focus();
  };

  const selectSuggestion = async (suggestion: LocationSuggestion) => {
    onChange(suggestion.label);
    setShowSuggestions(false);

    if (!onCurrencyDetected) return;

    // Prefer country from suggestion; otherwise do a one-shot lookup.
    const currency = suggestion.country || suggestion.countryCode
      ? await getCurrencyForCountry({ countryCode: suggestion.countryCode, countryName: suggestion.country })
      : await detectSupportedCurrencyFromLocation(suggestion.label);

    if (currency) onCurrencyDetected(currency);
  };

  const handleInputBlur = () => {
    if (!onCurrencyDetected) return;

    // Delay slightly so clicking a suggestion can update value first.
    window.setTimeout(async () => {
      const q = value.trim();
      if (!q) return;

      const detected = await detectSupportedCurrencyFromLocation(q);
      if (detected) onCurrencyDetected(detected);
    }, 150);
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      <Dialog open={showPermissionDialog} onOpenChange={(open) => !open && handleDeclineGeolocation()}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-sm p-4 sm:p-6">
          <div className="text-center mb-4 sm:mb-6">
            <div className="w-12 h-12 sm:w-16 sm:h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4">
              <Navigation className="w-6 h-6 sm:w-8 sm:h-8 text-gold" />
            </div>
            <h3 className="text-lg sm:text-xl font-serif text-charcoal mb-2">{t.locationInput.allowLocationAccess}</h3>
            <p className="text-xs sm:text-sm text-stone">
              {t.locationInput.locationAccessDescription}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
            <Button variant="minimal" onClick={handleDeclineGeolocation} className="flex-1 text-sm sm:text-base h-10 sm:h-11">
              {t.locationInput.enterManually}
            </Button>
            <Button variant="hero" onClick={handleGeolocation} className="flex-1 text-sm sm:text-base h-10 sm:h-11">
              {t.locationInput.allow}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Label className="flex items-center gap-2 text-charcoal">
        <MapPin className="w-4 h-4 text-gold" />
        {t.form.location}
      </Label>

      <div className="relative">
        <Input
          ref={inputRef}
          placeholder={t.form.locationPlaceholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setShowSuggestions(true)}
          onBlur={handleInputBlur}
          className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20 pr-20"
        />

        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && (
            <button
              onClick={() => onChange('')}
              className="p-1.5 text-stone hover:text-charcoal transition-colors"
              type="button"
              aria-label="Clear location"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={handleGeolocation}
            disabled={isLocating}
            type="button"
            className={cn(
              'p-1.5 rounded transition-colors',
              isLocating ? 'text-gold' : 'text-stone hover:text-gold'
            )}
            title="Detect my location"
            aria-label="Detect my location"
          >
            {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {showSuggestions && suggestions.length > 0 && (
        <div className="absolute z-10 w-full mt-1 bg-ivory border border-stone/20 rounded-md shadow-lg max-h-56 overflow-auto">
          {isSearching && (
            <div className="px-4 py-2.5 text-sm text-stone flex items-center gap-2 border-b border-stone/10">
              <Loader2 className="w-4 h-4 animate-spin text-gold" />
              {t.locationInput.searching}
            </div>
          )}
          {suggestions.map((s) => (
            <button
              key={`${s.label}-${s.countryCode ?? ''}`}
              onClick={() => selectSuggestion(s)}
              className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-gold/10 transition-colors flex items-center gap-2"
              type="button"
            >
              <Search className="w-3.5 h-3.5 text-stone" />
              <span className="truncate">{s.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
