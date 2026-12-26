// Location Input with Google Places Autocomplete + i18n support
// Falls back to offline bilingual defaults + explicit-submit Nominatim search
// if Google Places fails to load (OSMF Nominatim Usage Policy compliant).
//
// ## Modification Guide
// - Bilingual default suggestions + explicit Nominatim search + IME composition logic
//   live in `src/hooks/useNominatimSearch.ts`.
// - Browser geolocation + reverse geocode flow lives in `src/hooks/useGeolocation.ts`.
// - This component only owns: presentation, the Google Places integration, the
//   permission dialog, and the suggestion-pick currency detection.

import { useEffect, useRef, useState } from "react";
import { MapPin, Loader2, X, Navigation, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  getCurrencyForCountry,
  isSupportedCurrency,
  LocationSuggestion,
} from "@/lib/locationCurrency";
import { detectCurrencyFromLocation } from "@/config/currencyDirectory";
import { useLanguage } from "@/i18n/LanguageContext";
import { useGooglePlaces, PlaceResult } from "@/hooks/useGooglePlaces";
import { useNominatimSearch } from "@/hooks/useNominatimSearch";
import { useGeolocation } from "@/hooks/useGeolocation";

interface LocationInputProps {
  value: string;
  onChange: (value: string) => void;
  onCurrencyDetected?: (currency: string) => void;
  onUnsupportedCurrency?: (currency: string | null) => void;
}

// Selected location state for external access
export interface SelectedLocation {
  formattedAddress: string;
  placeId: string;
  name: string;
  country?: string;
  countryCode?: string;
}

export function LocationInput({
  value,
  onChange,
  onCurrencyDetected,
  onUnsupportedCurrency,
}: LocationInputProps) {
  const { language, t } = useLanguage();
  const [, setSelectedLocation] = useState<SelectedLocation | null>(null);
  // Initialize fallback synchronously when no Google Places key is configured,
  // so the Nominatim flow is active on first paint instead of after an effect.
  const [useFallback, setUseFallback] = useState(() => !import.meta.env.VITE_GOOGLE_PLACES_API_KEY);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const detectionSeqRef = useRef(0);
  const blurTimeoutRef = useRef<number | null>(null);

  const clearPendingBlurTimer = () => {
    if (blurTimeoutRef.current !== null) {
      window.clearTimeout(blurTimeoutRef.current);
      blurTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      detectionSeqRef.current += 1;
      clearPendingBlurTimer();
    };
  }, []);

  // Handle place selection from Google Places
  const handlePlaceSelect = async (place: PlaceResult) => {
    clearPendingBlurTimer();
    const seq = ++detectionSeqRef.current;
    const locationString = place.name || place.formattedAddress;
    onChange(locationString);
    setSelectedLocation({
      formattedAddress: place.formattedAddress,
      placeId: place.placeId,
      name: place.name,
      country: place.country,
      countryCode: place.countryCode,
    });
    if (onCurrencyDetected && place.countryCode) {
      const currency = await getCurrencyForCountry({
        countryCode: place.countryCode,
        countryName: place.country,
      });
      if (seq !== detectionSeqRef.current) return;
      if (currency && isSupportedCurrency(currency)) {
        onUnsupportedCurrency?.(null);
        onCurrencyDetected(currency);
      } else if (currency) {
        onUnsupportedCurrency?.(currency);
      }
    }
  };

  const { isLoaded: googleLoaded, error: googleError } = useGooglePlaces({
    inputRef,
    onPlaceSelect: handlePlaceSelect,
    types: ["(cities)"],
  });

  useEffect(() => {
    if (googleError) {
      console.warn("Google Places unavailable, using fallback:", googleError);
      setUseFallback(true);
    }
  }, [googleError]);

  const nominatim = useNominatimSearch({
    value,
    language,
    enabled: useFallback,
    onChange,
  });

  const geo = useGeolocation({
    language,
    value,
    onChange,
    onCurrencyDetected,
    onLocationResolved: setSelectedLocation,
  });

  // Click outside handler for fallback dropdown
  useEffect(() => {
    if (!useFallback) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        nominatim.setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [useFallback, nominatim]);

  const handleDeclineAndFocus = () => {
    geo.handleDeclineGeolocation();
    inputRef.current?.focus();
  };

  // Fallback: select suggestion
  const selectSuggestion = async (suggestion: LocationSuggestion) => {
    clearPendingBlurTimer();
    const seq = ++detectionSeqRef.current;
    onChange(suggestion.label);
    nominatim.setShowSuggestions(false);
    setSelectedLocation({
      formattedAddress: suggestion.label,
      placeId: "",
      name: suggestion.label,
      country: suggestion.country,
      countryCode: suggestion.countryCode,
    });

    if (!onCurrencyDetected) return;
    if (suggestion.country || suggestion.countryCode) {
      const currency = await getCurrencyForCountry({
        countryCode: suggestion.countryCode,
        countryName: suggestion.country,
      });
      if (seq !== detectionSeqRef.current) return;
      if (currency && isSupportedCurrency(currency)) {
        onUnsupportedCurrency?.(null);
        onCurrencyDetected(currency);
      } else if (currency) {
        onUnsupportedCurrency?.(currency);
      }
      return;
    }

    const offline = detectCurrencyFromLocation(suggestion.label);
    if (seq !== detectionSeqRef.current) return;
    if (offline && isSupportedCurrency(offline)) {
      onUnsupportedCurrency?.(null);
      onCurrencyDetected(offline);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    clearPendingBlurTimer();
    detectionSeqRef.current += 1;
    onUnsupportedCurrency?.(null);
    nominatim.handleInputChange(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!useFallback) return;
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && value.trim()) {
      e.preventDefault();
      void nominatim.triggerSearch();
    }
  };

  const handleInputBlur = () => {
    if (!onCurrencyDetected) return;
    clearPendingBlurTimer();
    const snapshot = value.trim();
    if (!snapshot) return;
    const seq = ++detectionSeqRef.current;
    blurTimeoutRef.current = window.setTimeout(() => {
      blurTimeoutRef.current = null;
      if (seq !== detectionSeqRef.current) return;
      // Offline dictionary lookup only — never guess currency via Nominatim limit=1 on blur.
      const detected = detectCurrencyFromLocation(snapshot);
      if (detected && isSupportedCurrency(detected)) {
        onUnsupportedCurrency?.(null);
        onCurrencyDetected(detected);
      }
    }, 150);
  };

  const handleClear = () => {
    clearPendingBlurTimer();
    detectionSeqRef.current += 1;
    onChange("");
    setSelectedLocation(null);
    onUnsupportedCurrency?.(null);
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      {/* Location Permission Dialog */}
      <Dialog
        open={geo.showPermissionDialog}
        onOpenChange={(open) => !open && handleDeclineAndFocus()}
      >
        <DialogContent className="w-[calc(100vw-2rem)] max-w-sm p-4 sm:p-6">
          <div className="text-center mb-4 sm:mb-6">
            <div className="w-12 h-12 sm:w-16 sm:h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4">
              <Navigation className="w-6 h-6 sm:w-8 sm:h-8 text-gold" />
            </div>
            <h3 className="text-lg sm:text-xl font-serif text-charcoal mb-2">
              {t.locationInput.allowLocationAccess}
            </h3>
            <p className="text-xs sm:text-sm text-stone">
              {t.locationInput.locationAccessDescription}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
            <Button
              variant="outline"
              onClick={handleDeclineAndFocus}
              className="flex-1 text-sm sm:text-base h-10 sm:h-11"
            >
              {t.locationInput.enterManually}
            </Button>
            <Button
              variant="hero"
              onClick={geo.handleGeolocation}
              className="flex-1 text-sm sm:text-base h-10 sm:h-11"
            >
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
          id="location-input"
          ref={inputRef}
          placeholder={t.form.locationPlaceholder}
          value={value}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => useFallback && nominatim.setShowSuggestions(true)}
          onClick={() => useFallback && nominatim.setShowSuggestions(true)}
          onBlur={handleInputBlur}
          onCompositionStart={nominatim.handleCompositionStart}
          onCompositionUpdate={nominatim.handleCompositionUpdate}
          onCompositionEnd={nominatim.handleCompositionEnd}
          className={cn("h-12 bg-ivory", useFallback ? "pr-28" : "pr-20")}
          autoComplete="off"
        />

        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {useFallback && value.trim().length > 0 && (
            <button
              onClick={() => void nominatim.triggerSearch()}
              disabled={nominatim.isSearching}
              className="p-1.5 text-stone hover:text-gold transition-colors"
              type="button"
              aria-label="Search location"
            >
              {nominatim.isSearching ? (
                <Loader2 className="w-4 h-4 animate-spin text-gold" />
              ) : (
                <Search className="w-4 h-4" />
              )}
            </button>
          )}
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
            onClick={geo.handleGeolocation}
            disabled={geo.isLocating}
            type="button"
            className={cn(
              "p-1.5 rounded transition-colors",
              geo.isLocating ? "text-gold" : "text-stone hover:text-gold"
            )}
            title={t.form.detectLocation}
            aria-label={t.form.detectLocation}
          >
            {geo.isLocating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Navigation className="w-4 h-4" />
            )}
          </button>
        </div>

        {useFallback &&
          nominatim.showSuggestions &&
          (nominatim.suggestions.length > 0 ||
            nominatim.isSearching ||
            value.trim().length > 0) && (
            <div className="absolute left-0 right-0 top-full mt-1 z-raised bg-ivory border border-stone/20 rounded-md shadow-lg max-h-56 overflow-auto">
              {nominatim.isSearching && (
                <div className="px-4 py-2.5 text-sm text-stone flex items-center gap-2 border-b border-stone/10">
                  <Loader2 className="w-4 h-4 animate-spin text-gold" />
                  {t.locationInput.searching}
                </div>
              )}
              {nominatim.suggestions.map((s) => (
                <button
                  key={`${s.label}-${s.countryCode ?? ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectSuggestion(s)}
                  className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-gold/10 transition-colors flex items-center gap-2"
                  type="button"
                >
                  <Search className="w-3.5 h-3.5 text-stone" />
                  <span className="truncate">{s.label}</span>
                </button>
              ))}
              {!nominatim.isSearching &&
                nominatim.suggestions.length === 0 &&
                value.trim().length > 0 && (
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void nominatim.triggerSearch()}
                    className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-gold/10 transition-colors flex items-center gap-2"
                    type="button"
                    data-action="nominatim-search-row"
                  >
                    <Search className="w-3.5 h-3.5 text-gold shrink-0" />
                    <span className="truncate">{value.trim()}</span>
                  </button>
                )}
            </div>
          )}
      </div>

      {!useFallback && !googleLoaded && !googleError && (
        <div className="text-xs text-stone flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Loading...</span>
        </div>
      )}
    </div>
  );
}
