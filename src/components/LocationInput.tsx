// Location Input with Google Places Autocomplete + i18n support
// Falls back to Nominatim search if Google Places fails to load

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { MapPin, Loader2, X, Navigation, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  detectSupportedCurrencyFromLocation,
  getCurrencyForCountry,
  isSupportedCurrency,
  LocationSuggestion,
  searchLocationSuggestions,
} from "@/lib/locationCurrency";
import { useLanguage } from "@/i18n/LanguageContext";
import { useGooglePlaces, PlaceResult } from "@/hooks/useGooglePlaces";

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
  { label: "New York City, USA", countryCode: "US" },
  { label: "Shanghai, China", countryCode: "CN" },
  { label: "Osaka, Japan", countryCode: "JP" },
  { label: "Berlin, Germany", countryCode: "DE" },
  { label: "Mumbai, India", countryCode: "IN" },
  { label: "London, UK", countryCode: "GB" },
  { label: "Paris, France", countryCode: "FR" },
  { label: "Bologna, Italy", countryCode: "IT" },
  { label: "Melbourne, Australia", countryCode: "AU" },
  { label: "Seoul, South Korea", countryCode: "KR" },
  { label: "Barcelona, Spain", countryCode: "ES" },
  { label: "Mexico City, Mexico", countryCode: "MX" },
  { label: "Bangkok, Thailand", countryCode: "TH" },
  { label: "Ho Chi Minh City, Vietnam", countryCode: "VN" },
  { label: "Lima, Peru", countryCode: "PE" },
];

const DEFAULT_SUGGESTIONS_ZH: LocationSuggestion[] = [
  { label: "纽约市, 美国", countryCode: "US" },
  { label: "上海, 中国", countryCode: "CN" },
  { label: "大阪, 日本", countryCode: "JP" },
  { label: "柏林, 德国", countryCode: "DE" },
  { label: "孟买, 印度", countryCode: "IN" },
  { label: "伦敦, 英国", countryCode: "GB" },
  { label: "巴黎, 法国", countryCode: "FR" },
  { label: "博洛尼亚, 意大利", countryCode: "IT" },
  { label: "墨尔本, 澳大利亚", countryCode: "AU" },
  { label: "首尔, 韩国", countryCode: "KR" },
  { label: "巴塞罗那, 西班牙", countryCode: "ES" },
  { label: "墨西哥城, 墨西哥", countryCode: "MX" },
  { label: "曼谷, 泰国", countryCode: "TH" },
  { label: "胡志明市, 越南", countryCode: "VN" },
  { label: "利马, 秘鲁", countryCode: "PE" },
];

export function LocationInput({ value, onChange, onCurrencyDetected }: LocationInputProps) {
  const { language, t } = useLanguage();
  const [showPermissionDialog, setShowPermissionDialog] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // Fallback mode state (when Google Places fails)
  const [useFallback, setUseFallback] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>(
    language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN
  );
  const [isSearching, setIsSearching] = useState(false);

  // Selected location for external access
  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);
  const isComposingRef = useRef(false);
  const pendingSearchRef = useRef<string | null>(null); // NEW: Track pending search after composition

  // Handle place selection from Google Places
  const handlePlaceSelect = useCallback(
    async (place: PlaceResult) => {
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
        if (currency && isSupportedCurrency(currency)) onCurrencyDetected(currency);
      }
    },
    [onChange, onCurrencyDetected]
  );

  // Initialize Google Places Autocomplete
  const { isLoaded: googleLoaded, error: googleError } = useGooglePlaces({
    inputRef,
    onPlaceSelect: handlePlaceSelect,
    types: ["(cities)"],
  });

  // Switch to fallback mode if Google Places fails
  useEffect(() => {
    if (googleError) {
      console.warn("Google Places unavailable, using fallback:", googleError);
      setUseFallback(true);
    }
  }, [googleError]);

  // Update default suggestions when language changes
  useEffect(() => {
    if (useFallback) {
      setSuggestions(language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
    }
  }, [language, useFallback]);

  // Show permission dialog on first visit
  useEffect(() => {
    const hasAskedLocation = sessionStorage.getItem("eatae-location-asked");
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
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [useFallback]);

  const normalized = useMemo(() => value.trim(), [value]);

  // NEW: Separate function to perform search
  const performSearch = useCallback(
    async (query: string) => {
      if (!query) {
        setSuggestions(language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
        return;
      }

      try {
        searchAbortRef.current?.abort();
        const controller = new AbortController();
        searchAbortRef.current = controller;

        setIsSearching(true);
        const results = await searchLocationSuggestions(query, {
          limit: 6,
          signal: controller.signal,
          language,
        });
        setSuggestions(
          results.length
            ? results
            : language === "zh"
              ? DEFAULT_SUGGESTIONS_ZH
              : DEFAULT_SUGGESTIONS_EN
        );
      } catch {
        setSuggestions(language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
      } finally {
        setIsSearching(false);
      }
    },
    [language]
  );

  // Fallback search with Nominatim - MODIFIED to handle pending searches
  useEffect(() => {
    if (!useFallback || !showSuggestions) return;

    const q = value.trim();

    // 1. If we have a pending search from handleCompositionEnd, do it NOW.
    if (pendingSearchRef.current !== null) {
      const searchQuery = pendingSearchRef.current;
      pendingSearchRef.current = null;
      performSearch(searchQuery);
      return;
    }

    // 2. Clear previous debounce timers
    if (debounceRef.current) window.clearTimeout(debounceRef.current);

    if (!q) {
      setSuggestions(language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
      return;
    }

    // 3. The Debounce Timer
    debounceRef.current = window.setTimeout(() => {
      // If the user is STILL typing Pinyin, don't search yet to save API calls.
      // BUT, if they just finished or are typing English, go ahead.
      if (!isComposingRef.current) {
        performSearch(q);
      }
    }, 300);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
    // IMPORTANT: Ensure 'value' is the primary dependency
  }, [value, showSuggestions, useFallback, performSearch, language]);

  // Handle geolocation with language-aware reverse geocoding
  const handleGeolocation = async () => {
    setShowPermissionDialog(false);
    sessionStorage.setItem("eatae-location-asked", "true");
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
      const acceptLang = language === "zh" ? "zh-CN" : "en";

      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`,
        { headers: { "Accept-Language": acceptLang } }
      );

      if (!response.ok) return;

      const data = await response.json();
      const city =
        data.address?.city || data.address?.town || data.address?.village || data.address?.county;
      const country = data.address?.country;
      const countryCode = data.address?.country_code
        ? String(data.address.country_code).toUpperCase()
        : undefined;

      if (!city) return;

      const locationString = country ? `${city}, ${country}` : city;
      onChange(locationString);

      // Store selected location
      setSelectedLocation({
        formattedAddress: locationString,
        placeId: "",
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
    sessionStorage.setItem("eatae-location-asked", "true");
    inputRef.current?.focus();
  };

  // Fallback: select suggestion
  const selectSuggestion = async (suggestion: LocationSuggestion) => {
    onChange(suggestion.label);
    setShowSuggestions(false);

    // Store selected location
    setSelectedLocation({
      formattedAddress: suggestion.label,
      placeId: "",
      name: suggestion.label,
      country: suggestion.country,
      countryCode: suggestion.countryCode,
    });

    if (!onCurrencyDetected) return;

    const currency =
      suggestion.country || suggestion.countryCode
        ? await getCurrencyForCountry({
            countryCode: suggestion.countryCode,
            countryName: suggestion.country,
          })
        : await detectSupportedCurrencyFromLocation(suggestion.label);

    if (currency && isSupportedCurrency(currency)) onCurrencyDetected(currency);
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

  // ADD THIS NEW FUNCTION HERE ↓↓↓
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;

    // ALWAYS update the input value (so Pinyin appears)
    onChange(newValue);

    // Only show the dropdown if not composing;
    // actual searching is handled by the useEffect
    if (useFallback && newValue.trim().length > 0) {
      setShowSuggestions(true);
    }
  };

  // IME composition handlers - MODIFIED
  const handleCompositionStart = () => {
    console.log("🎯 IME Composition started");
    isComposingRef.current = true;
  };

  const handleCompositionUpdate = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    console.log("✅ IME Composition ended:", e.currentTarget.value);
    isComposingRef.current = false;

    const finalValue = e.currentTarget.value;
    onChange(finalValue);

    if (useFallback && finalValue.trim()) {
      setShowSuggestions(true);
      pendingSearchRef.current = finalValue.trim(); // ← USE THIS INSTEAD
    }

    // Google Places sync
    setTimeout(() => {
      if (inputRef.current) {
        const inputEvent = new Event("input", { bubbles: true });
        inputRef.current.dispatchEvent(inputEvent);
      }
    }, 0);
  };

  // Clear input and reset selected location
  const handleClear = () => {
    onChange("");
    setSelectedLocation(null);
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      {/* Location Permission Dialog */}
      <Dialog
        open={showPermissionDialog}
        onOpenChange={(open) => !open && handleDeclineGeolocation()}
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
              variant="minimal"
              onClick={handleDeclineGeolocation}
              className="flex-1 text-sm sm:text-base h-10 sm:h-11"
            >
              {t.locationInput.enterManually}
            </Button>
            <Button
              variant="hero"
              onClick={handleGeolocation}
              className="flex-1 text-sm sm:text-base h-10 sm:h-11"
            >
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
          onChange={handleInputChange}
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
              "p-1.5 rounded transition-colors",
              isLocating ? "text-gold" : "text-stone hover:text-gold"
            )}
            title={t.form.detectLocation}
            aria-label={t.form.detectLocation}
          >
            {isLocating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Navigation className="w-4 h-4" />
            )}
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
              key={`${s.label}-${s.countryCode ?? ""}`}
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
