// Location Input with Google Places Autocomplete + i18n support
// Falls back to Nominatim search if Google Places fails to load

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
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
import { useGooglePlaces, PlaceResult } from '@/hooks/useGooglePlaces';

interface LocationInputProps {
  value: string;
  onChange: (value: string) => void;
  onCurrencyDetected?: (currency: string) => void;
}

// Selected location state for external access
export interface SelectedLocation {
  formattedAddress: string;
  placeId: string;
  name: string;
  country?: string;
  countryCode?: string;
}

// Default suggestions for fallback mode (bilingual)
const DEFAULT_SUGGESTIONS_EN: LocationSuggestion[] = [
  { label: 'Sydney, Australia', countryCode: 'AU' },
  { label: 'Melbourne, Australia', countryCode: 'AU' },
  { label: 'Shanghai, China', countryCode: 'CN' },
  { label: 'Beijing, China', countryCode: 'CN' },
  { label: 'Hong Kong', countryCode: 'HK' },
  { label: 'Singapore', countryCode: 'SG' },
  { label: 'New York, USA', countryCode: 'US' },
  { label: 'London, UK', countryCode: 'GB' },
];

const DEFAULT_SUGGESTIONS_ZH: LocationSuggestion[] = [
  { label: '\u6089\u5C3C, \u6FB3\u5927\u5229\u4E9A', countryCode: 'AU' }, // Sydney, Australia
  { label: '\u58A8\u5C14\u672C, \u6FB3\u5927\u5229\u4E9A', countryCode: 'AU' }, // Melbourne, Australia
  { label: '\u4E0A\u6D77, \u4E2D\u56FD', countryCode: 'CN' }, // Shanghai, China
  { label: '\u5317\u4EAC, \u4E2D\u56FD', countryCode: 'CN' }, // Beijing, China
  { label: '\u9999\u6E2F', countryCode: 'HK' }, // Hong Kong
  { label: '\u65B0\u52A0\u5761', countryCode: 'SG' }, // Singapore
  { label: '\u7EBD\u7EA6, \u7F8E\u56FD', countryCode: 'US' }, // New York, USA
  { label: '\u4F26\u6566, \u82F1\u56FD', countryCode: 'GB' }, // London, UK
];

export function LocationInput({ value, onChange, onCurrencyDetected }: LocationInputProps) {
  const { language, t } = useLanguage();
  const [showPermissionDialog, setShowPermissionDialog] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // Fallback mode state (when Google Places fails)
  const [useFallback, setUseFallback] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>(
    language === 'zh' ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN
  );
  const [isSearching, setIsSearching] = useState(false);
  
  // Selected location for external access
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);
  const isComposingRef = useRef(false); // Track IME composition
  const compositionJustEndedRef = useRef(false); // Track if composition just ended
  const lastSearchedQueryRef = useRef<string>(''); // Track last search to prevent duplicates

  // Handle place selection from Google Places
  const handlePlaceSelect = useCallback(async (place: PlaceResult) => {
    const locationString = place.name || place.formattedAddress;
    onChange(locationString);
    
    // Store the full place object
    setSelectedLocation({
      formattedAddress: place.formattedAddress,
      placeId: place.placeId,
      name: place.name,
      country: place.country,
      countryCode: place.countryCode,
    });

    // Detect currency from the selected place
    if (onCurrencyDetected && place.countryCode) {
      const currency = await getCurrencyForCountry({
        countryCode: place.countryCode,
        countryName: place.country,
      });
      if (currency) onCurrencyDetected(currency);
    }
  }, [onChange, onCurrencyDetected]);

  // Initialize Google Places Autocomplete
  const { isLoaded: googleLoaded, error: googleError } = useGooglePlaces({
    inputRef,
    onPlaceSelect: handlePlaceSelect,
    types: ['(cities)'],
  });

  // Switch to fallback mode if Google Places fails
  useEffect(() => {
    if (googleError) {
      console.warn('Google Places unavailable, using fallback:', googleError);
      setUseFallback(true);
    }
  }, [googleError]);

  // Update default suggestions when language changes
  useEffect(() => {
    if (useFallback) {
      setSuggestions(language === 'zh' ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
    }
  }, [language, useFallback]);

  // Show permission dialog on first visit
  useEffect(() => {
    const hasAskedLocation = sessionStorage.getItem('whateat-location-asked');
    if (!hasAskedLocation && !value) {
      setShowPermissionDialog(true);
    }
  }, [value]);

  // Click outside handler for fallback dropdown
  useEffect(() => {
    if (!useFallback) return;
    
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [useFallback]);

  const normalized = useMemo(() => value.trim(), [value]);

  // Fallback search with Nominatim (with language support)
  useEffect(() => {
    if (!useFallback || !showSuggestions) return;

    if (debounceRef.current) window.clearTimeout(debounceRef.current);

    const q = normalized;
    if (!q) {
      setSuggestions(language === 'zh' ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
      lastSearchedQueryRef.current = '';
      return;
    }

    // Don't search while IME is composing
    if (isComposingRef.current) return;

    // Prevent duplicate searches (except when composition just ended)
    if (q === lastSearchedQueryRef.current && !compositionJustEndedRef.current) return;

    // If composition just ended, search immediately without debounce
    const debounceTime = compositionJustEndedRef.current ? 0 : 300;

    debounceRef.current = window.setTimeout(async () => {
      // Reset composition flag right before search starts
      compositionJustEndedRef.current = false;
      lastSearchedQueryRef.current = q;
      
      try {
        searchAbortRef.current?.abort();
        const controller = new AbortController();
        searchAbortRef.current = controller;

        setIsSearching(true);
        const results = await searchLocationSuggestions(q, { 
          limit: 6, 
          signal: controller.signal,
          language, // Pass current language
        });
        setSuggestions(results.length ? results : (language === 'zh' ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN));
      } catch {
        setSuggestions(language === 'zh' ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
      } finally {
        setIsSearching(false);
      }
    }, debounceTime);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [normalized, showSuggestions, useFallback, language]);

  // Handle geolocation with language-aware reverse geocoding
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
      const acceptLang = language === 'zh' ? 'zh-CN' : 'en';

      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`,
        { headers: { 'Accept-Language': acceptLang } }
      );

      if (!response.ok) return;

      const data = await response.json();
      const city = data.address?.city || data.address?.town || data.address?.village || data.address?.county;
      const country = data.address?.country;
      const countryCode = data.address?.country_code ? String(data.address.country_code).toUpperCase() : undefined;

      if (!city) return;

      const locationString = country ? `${city}, ${country}` : city;
      onChange(locationString);

      // Store selected location
      setSelectedLocation({
        formattedAddress: locationString,
        placeId: '',
        name: city,
        country,
        countryCode,
      });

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

  // Fallback: select suggestion
  const selectSuggestion = async (suggestion: LocationSuggestion) => {
    onChange(suggestion.label);
    setShowSuggestions(false);

    // Store selected location
    setSelectedLocation({
      formattedAddress: suggestion.label,
      placeId: '',
      name: suggestion.label,
      country: suggestion.country,
      countryCode: suggestion.countryCode,
    });

    if (!onCurrencyDetected) return;

    const currency = suggestion.country || suggestion.countryCode
      ? await getCurrencyForCountry({ countryCode: suggestion.countryCode, countryName: suggestion.country })
      : await detectSupportedCurrencyFromLocation(suggestion.label);

    if (currency) onCurrencyDetected(currency);
  };

  const handleInputBlur = () => {
    if (!onCurrencyDetected) return;

    window.setTimeout(async () => {
      const q = value.trim();
      if (!q) return;

      const detected = await detectSupportedCurrencyFromLocation(q);
      if (detected) onCurrencyDetected(detected);
    }, 150);
  };

  // IME composition handlers for Chinese/Japanese input
  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionUpdate = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    compositionJustEndedRef.current = true;
    
    const inputElement = inputRef.current;
    if (inputElement) {
      const currentValue = inputElement.value;
      
      // Commit the final composed value to parent state immediately
      onChange(currentValue);
      
      // CRITICAL: Set DOM value directly and dispatch native input event
      // This ensures Google Places Autocomplete sees the Chinese characters immediately
      inputElement.value = currentValue;
      
      // Open dropdown immediately in fallback mode
      if (useFallback) {
        setShowSuggestions(true);
      }
      
      setTimeout(() => {
        if (inputRef.current) {
          const inputEvent = new Event('input', { bubbles: true });
          inputRef.current.dispatchEvent(inputEvent);
        }
      }, 30);
    }
  };

  // Clear input and reset selected location
  const handleClear = () => {
    onChange('');
    setSelectedLocation(null);
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      {/* Location Permission Dialog */}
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

      {/* Label */}
      <Label className="flex items-center gap-2 text-charcoal">
        <MapPin className="w-4 h-4 text-gold" />
        {t.form.location}
      </Label>

      {/* Input Field */}
      <div className="relative">
        <Input
          id="location-input"
          ref={inputRef}
          placeholder={t.form.locationPlaceholder}
          value={value}
          onChange={(e) => {
            // Always update state immediately, regardless of composition status
            // This ensures React state stays in sync
            onChange(e.target.value);
          }}
          onFocus={() => useFallback && setShowSuggestions(true)}
          onBlur={handleInputBlur}
          onCompositionStart={handleCompositionStart}
          onCompositionUpdate={handleCompositionUpdate}
          onCompositionEnd={handleCompositionEnd}
          className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20 pr-20"
          autoComplete="off"
        />

        {/* Action Buttons */}
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && (
            <button
              onClick={handleClear}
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
            title={t.form.detectLocation}
            aria-label={t.form.detectLocation}
          >
            {isLocating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Fallback Suggestions Dropdown */}
      {useFallback && showSuggestions && suggestions.length > 0 && (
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

      {/* Loading indicator for Google Places */}
      {!useFallback && !googleLoaded && !googleError && (
        <div className="text-xs text-stone flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Loading...</span>
        </div>
      )}
    </div>
  );
}
