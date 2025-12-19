import { useState, useEffect, useRef } from 'react';
import { MapPin, Loader2, X, Navigation } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

interface LocationInputProps {
  value: string;
  onChange: (value: string) => void;
  onCurrencyDetected?: (currency: string) => void;
}

// Common city suggestions
const CITY_SUGGESTIONS = [
  'Sydney, Australia',
  'Melbourne, Australia',
  'Shanghai, China',
  'Beijing, China',
  'Hong Kong',
  'Singapore',
  'New York, USA',
  'Los Angeles, USA',
  'San Francisco, USA',
  'London, UK',
  'Paris, France',
  'Tokyo, Japan',
  'Seoul, South Korea',
  'Bangkok, Thailand',
  'Taipei, Taiwan',
];

export function LocationInput({ value, onChange, onCurrencyDetected }: LocationInputProps) {
  const [showPermissionDialog, setShowPermissionDialog] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [filteredSuggestions, setFilteredSuggestions] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Check if we should prompt for location
    const hasAskedLocation = sessionStorage.getItem('whateat-location-asked');
    if (!hasAskedLocation && !value) {
      setShowPermissionDialog(true);
    }
  }, [value]);

  useEffect(() => {
    // Filter suggestions based on input
    if (value.length > 0) {
      const filtered = CITY_SUGGESTIONS.filter(city =>
        city.toLowerCase().includes(value.toLowerCase())
      );
      setFilteredSuggestions(filtered);
    } else {
      setFilteredSuggestions(CITY_SUGGESTIONS.slice(0, 6));
    }
  }, [value]);

  useEffect(() => {
    // Close suggestions when clicking outside
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
          maximumAge: 300000, // 5 minutes cache
        });
      });

      const { latitude, longitude } = position.coords;
      
      // Reverse geocoding using OpenStreetMap Nominatim
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`,
        { headers: { 'Accept-Language': 'en' } }
      );
      
      if (response.ok) {
        const data = await response.json();
        const city = data.address?.city || data.address?.town || data.address?.village || data.address?.county;
        const country = data.address?.country;
        
        if (city) {
          const locationString = country ? `${city}, ${country}` : city;
          onChange(locationString);
          
          // Detect currency based on country
          if (onCurrencyDetected && country) {
            const currencyMap: Record<string, string> = {
              'Australia': 'AUD',
              'United States': 'USD',
              'China': 'CNY',
              'Hong Kong': 'HKD',
              'Singapore': 'SGD',
              'United Kingdom': 'GBP',
              'France': 'EUR',
              'Germany': 'EUR',
              'Italy': 'EUR',
              'Spain': 'EUR',
            };
            const detectedCurrency = currencyMap[country];
            if (detectedCurrency) {
              onCurrencyDetected(detectedCurrency);
            }
          }
        }
      }
    } catch (error) {
      console.log('Geolocation failed, user can enter manually');
    } finally {
      setIsLocating(false);
    }
  };

  const handleDeclineGeolocation = () => {
    setShowPermissionDialog(false);
    sessionStorage.setItem('whateat-location-asked', 'true');
    inputRef.current?.focus();
  };

  const detectCurrency = (location: string) => {
    if (!onCurrencyDetected) return;
    const lower = location.toLowerCase();
    if (lower.includes('australia')) onCurrencyDetected('AUD');
    else if (lower.includes('usa') || lower.includes('united states') || lower.includes('new york') || lower.includes('los angeles') || lower.includes('san francisco')) onCurrencyDetected('USD');
    else if (lower.includes('china') || lower.includes('shanghai') || lower.includes('beijing')) onCurrencyDetected('CNY');
    else if (lower.includes('hong kong')) onCurrencyDetected('HKD');
    else if (lower.includes('singapore')) onCurrencyDetected('SGD');
    else if (lower.includes('uk') || lower.includes('united kingdom') || lower.includes('london')) onCurrencyDetected('GBP');
    else if (lower.includes('france') || lower.includes('paris') || lower.includes('germany') || lower.includes('italy') || lower.includes('spain')) onCurrencyDetected('EUR');
    else if (lower.includes('japan') || lower.includes('tokyo')) onCurrencyDetected('JPY');
    else if (lower.includes('korea') || lower.includes('seoul')) onCurrencyDetected('KRW');
    else if (lower.includes('thailand') || lower.includes('bangkok')) onCurrencyDetected('THB');
    else if (lower.includes('taiwan') || lower.includes('taipei')) onCurrencyDetected('TWD');
  };

  const selectSuggestion = (suggestion: string) => {
    onChange(suggestion);
    setShowSuggestions(false);
    detectCurrency(suggestion);
  };

  const handleInputChange = (val: string) => {
    onChange(val);
  };

  const handleInputBlur = () => {
    // Detect currency when user finishes typing
    if (value) {
      detectCurrency(value);
    }
  };

  return (
    <div ref={containerRef} className="relative space-y-2">
      {/* Permission Dialog - using Dialog component for proper portal behavior */}
      <Dialog open={showPermissionDialog} onOpenChange={(open) => !open && handleDeclineGeolocation()}>
        <DialogContent className="sm:max-w-sm p-6">
          <div className="text-center mb-6">
            <div className="w-16 h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <Navigation className="w-8 h-8 text-gold" />
            </div>
            <h3 className="text-xl font-serif text-charcoal mb-2">Allow Location Access?</h3>
            <p className="text-sm text-stone">
              WhatEat can detect your location automatically to suggest local seasonal ingredients.
            </p>
          </div>
          <div className="flex gap-3">
            <Button
              variant="minimal"
              onClick={handleDeclineGeolocation}
              className="flex-1"
            >
              Enter Manually
            </Button>
            <Button
              variant="hero"
              onClick={handleGeolocation}
              className="flex-1"
            >
              Allow
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Label className="flex items-center gap-2 text-charcoal">
        <MapPin className="w-4 h-4 text-gold" />
        Location
      </Label>
      
      <div className="relative">
        <Input
          ref={inputRef}
          placeholder="Enter your city (e.g., Sydney, Melbourne)"
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => setShowSuggestions(true)}
          onBlur={handleInputBlur}
          className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20 pr-20"
        />
        
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && (
            <button
              onClick={() => onChange('')}
              className="p-1.5 text-stone hover:text-charcoal transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={handleGeolocation}
            disabled={isLocating}
            className={cn(
              "p-1.5 rounded transition-colors",
              isLocating ? "text-gold" : "text-stone hover:text-gold"
            )}
            title="Detect my location"
          >
            {isLocating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Navigation className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Suggestions dropdown */}
      {showSuggestions && filteredSuggestions.length > 0 && (
        <div className="absolute z-10 w-full mt-1 bg-ivory border border-stone/20 rounded-md shadow-lg max-h-48 overflow-auto">
          {filteredSuggestions.map((suggestion) => (
            <button
              key={suggestion}
              onClick={() => selectSuggestion(suggestion)}
              className="w-full px-4 py-2.5 text-left text-sm text-charcoal hover:bg-gold/10 transition-colors flex items-center gap-2"
            >
              <MapPin className="w-3.5 h-3.5 text-stone" />
              {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
