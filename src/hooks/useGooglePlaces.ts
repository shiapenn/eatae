// Google Places Autocomplete Hook with i18n support
// Dynamically loads Google Maps script and reinitializes on language change

/// <reference types="google.maps" />

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage, SiteLanguage } from '@/i18n/LanguageContext';

declare global {
  interface Window {
    google?: typeof google;
    initGooglePlaces?: () => void;
  }
}

export interface PlaceResult {
  formattedAddress: string;
  placeId: string;
  name: string;
  country?: string;
  countryCode?: string;
  city?: string;
  lat?: number;
  lng?: number;
}

interface UseGooglePlacesOptions {
  inputRef: React.RefObject<HTMLInputElement>;
  onPlaceSelect?: (place: PlaceResult) => void;
  types?: string[];
}

const SCRIPT_ID = 'google-places-script';

function getLanguageCode(lang: SiteLanguage): string {
  // Support both Simplified (zh-CN) and the hook uses the app setting
  // The app currently uses 'zh' for Simplified Chinese
  // For Traditional Chinese support, we could extend SiteLanguage in the future
  return lang === 'zh' ? 'zh-CN' : 'en';
}

// Track script loading state globally
let scriptLoadPromise: Promise<void> | null = null;
let currentScriptLanguage: string | null = null;

async function loadGooglePlacesScript(language: string, apiKey: string): Promise<void> {
  // If already loaded with same language, return
  if (window.google?.maps?.places && currentScriptLanguage === language) {
    return;
  }

  // Remove existing script if language changed
  const existingScript = document.getElementById(SCRIPT_ID);
  if (existingScript) {
    existingScript.remove();
    // Clear Google Maps from window to force reload
    if (window.google?.maps) {
      delete (window as any).google.maps;
    }
    scriptLoadPromise = null;
  }

  // Create new script loading promise
  if (!scriptLoadPromise || currentScriptLanguage !== language) {
    currentScriptLanguage = language;
    scriptLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&language=${language}&callback=initGooglePlaces`;
      script.async = true;
      script.defer = true;

      window.initGooglePlaces = () => {
        resolve();
      };

      script.onerror = () => {
        scriptLoadPromise = null;
        currentScriptLanguage = null;
        reject(new Error('Failed to load Google Places API'));
      };

      document.head.appendChild(script);
    });
  }

  return scriptLoadPromise;
}

export function useGooglePlaces({
  inputRef,
  onPlaceSelect,
  types = ['(cities)'],
}: UseGooglePlacesOptions) {
  const { language } = useLanguage();
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);
  const listenerRef = useRef<google.maps.MapsEventListener | null>(null);
  const lastLanguageRef = useRef<SiteLanguage | null>(null);

  // Extract place details from Google Places result
  const extractPlaceDetails = useCallback((place: google.maps.places.PlaceResult): PlaceResult | null => {
    if (!place.formatted_address && !place.name) return null;

    let country: string | undefined;
    let countryCode: string | undefined;
    let city: string | undefined;

    if (place.address_components) {
      for (const component of place.address_components) {
        if (component.types.includes('country')) {
          country = component.long_name;
          countryCode = component.short_name;
        }
        if (
          component.types.includes('locality') ||
          component.types.includes('administrative_area_level_1') ||
          component.types.includes('administrative_area_level_2')
        ) {
          if (!city) {
            city = component.long_name;
          }
        }
      }
    }

    return {
      formattedAddress: place.formatted_address || place.name || '',
      placeId: place.place_id || '',
      name: place.name || place.formatted_address || '',
      country,
      countryCode,
      city,
      lat: place.geometry?.location?.lat(),
      lng: place.geometry?.location?.lng(),
    };
  }, []);

  // Initialize or reinitialize autocomplete
  const initAutocomplete = useCallback(async () => {
    if (!inputRef.current) return;

    const apiKey = import.meta.env.VITE_GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      setError('Google Places API key not configured');
      return;
    }

    try {
      const langCode = getLanguageCode(language);
      await loadGooglePlacesScript(langCode, apiKey);

      // Clean up previous autocomplete instance
      if (listenerRef.current) {
        google.maps.event.removeListener(listenerRef.current);
        listenerRef.current = null;
      }

      // Google Places Autocomplete doesn't have a destroy method,
      // but we can create a new one which replaces the old
      if (window.google?.maps?.places) {
        const autocomplete = new google.maps.places.Autocomplete(inputRef.current, {
          types,
          fields: ['formatted_address', 'place_id', 'name', 'address_components', 'geometry'],
        });

        listenerRef.current = autocomplete.addListener('place_changed', () => {
          const place = autocomplete.getPlace();
          if (place && onPlaceSelect) {
            const details = extractPlaceDetails(place);
            if (details) {
              onPlaceSelect(details);
            }
          }
        });

        autocompleteRef.current = autocomplete;
        setIsLoaded(true);
        setError(null);
        lastLanguageRef.current = language;
      }
    } catch (err) {
      console.error('Failed to initialize Google Places:', err);
      setError(err instanceof Error ? err.message : 'Failed to load Google Places');
      setIsLoaded(false);
    }
  }, [inputRef, language, types, onPlaceSelect, extractPlaceDetails]);

  // Initialize on mount and reinitialize on language change
  useEffect(() => {
    // Skip if language hasn't changed (except for initial load)
    if (lastLanguageRef.current !== null && lastLanguageRef.current === language) {
      return;
    }

    initAutocomplete();

    return () => {
      if (listenerRef.current) {
        google.maps.event.removeListener(listenerRef.current);
        listenerRef.current = null;
      }
    };
  }, [language, initAutocomplete]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (listenerRef.current) {
        google.maps.event.removeListener(listenerRef.current);
        listenerRef.current = null;
      }
    };
  }, []);

  return {
    isLoaded,
    error,
    autocomplete: autocompleteRef.current,
  };
}
