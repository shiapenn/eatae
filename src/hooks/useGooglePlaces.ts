/**
 * ## Modification Guide
 * Design: LocationInput owns tokens and the editable fallback.
 * Logic: share one page-lifetime SDK promise; SDK failure restores manual entry.
 * Data: Google Places; Nominatim supplies bilingual fallback after SDK failure.
 */

/// <reference types="google.maps" />

import { useCallback, useEffect, useRef, useState } from "react";
import { useLanguage, SiteLanguage } from "@/i18n/LanguageContext";

declare global {
  interface Window {
    google?: typeof google;
    initGooglePlaces?: () => void;
    gm_authFailure?: () => void;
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

const SCRIPT_ID = "google-places-script";
const FAILURE_EVENT = "eatae-google-places-unavailable";
const DEFAULT_TYPES = ["(cities)"];

function getLanguageCode(lang: SiteLanguage): string {
  return lang === "zh" ? "zh-CN" : "en";
}

// Track script loading state globally
let scriptLoadPromise: Promise<void> | null = null;
let sdkUnavailable = false;

async function loadGooglePlacesScript(language: string, apiKey: string): Promise<void> {
  if (sdkUnavailable) throw new Error("Google Places unavailable");
  // Google registers global custom elements: removing/reloading the SDK on a
  // form render or language change is unsafe. Share one page-lifetime load.
  if (window.google?.maps?.places) return;
  if (scriptLoadPromise) return scriptLoadPromise;

  // Create new script loading promise
  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise((resolve, reject) => {
      const fail = () => {
        sdkUnavailable = true;
        window.dispatchEvent(new Event(FAILURE_EVENT));
        reject(new Error("Google Places unavailable"));
      };
      window.gm_authFailure = fail;
      const timeout = window.setTimeout(fail, 10000);
      const script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&language=${language}&loading=async&callback=initGooglePlaces`;
      script.async = true;
      script.defer = true;

      window.initGooglePlaces = () => {
        window.clearTimeout(timeout);
        resolve();
      };

      script.onerror = () => {
        window.clearTimeout(timeout);
        fail();
      };

      document.head.appendChild(script);
    });
  }

  return scriptLoadPromise;
}

export function useGooglePlaces({
  inputRef,
  onPlaceSelect,
  types = DEFAULT_TYPES,
}: UseGooglePlacesOptions) {
  const { language } = useLanguage();
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);
  const listenerRef = useRef<google.maps.MapsEventListener | null>(null);
  const lastLanguageRef = useRef<SiteLanguage | null>(null);
  const recoveryObserverRef = useRef<MutationObserver | null>(null);
  const selectRef = useRef(onPlaceSelect);
  selectRef.current = onPlaceSelect;
  const typesRef = useRef(types);
  typesRef.current = types;

  // Extract place details from Google Places result
  const extractPlaceDetails = useCallback(
    (place: google.maps.places.PlaceResult): PlaceResult | null => {
      if (!place.formatted_address && !place.name) return null;

      let country: string | undefined;
      let countryCode: string | undefined;
      let city: string | undefined;

      if (place.address_components) {
        for (const component of place.address_components) {
          if (component.types.includes("country")) {
            country = component.long_name;
            countryCode = component.short_name;
          }
          if (
            component.types.includes("locality") ||
            component.types.includes("administrative_area_level_1") ||
            component.types.includes("administrative_area_level_2")
          ) {
            if (!city) {
              city = component.long_name;
            }
          }
        }
      }

      return {
        formattedAddress: place.formatted_address || place.name || "",
        placeId: place.place_id || "",
        name: place.name || place.formatted_address || "",
        country,
        countryCode,
        city,
        lat: place.geometry?.location?.lat(),
        lng: place.geometry?.location?.lng(),
      };
    },
    []
  );

  // Initialize or reinitialize autocomplete
  const initAutocomplete = useCallback(async () => {
    if (!inputRef.current) return;

    const apiKey = import.meta.env.VITE_GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      setError("Google Places API key not configured");
      return;
    }

    try {
      const langCode = getLanguageCode(language);
      await loadGooglePlacesScript(langCode, apiKey);
      if (sdkUnavailable || !inputRef.current) return;

      // Clean up previous autocomplete instance
      if (listenerRef.current) {
        google.maps.event.removeListener(listenerRef.current);
        listenerRef.current = null;
      }

      // Google Places Autocomplete doesn't have a destroy method,
      // but we can create a new one which replaces the old
      if (window.google?.maps?.places) {
        const autocomplete = new google.maps.places.Autocomplete(inputRef.current, {
          types: typesRef.current,
          fields: ["formatted_address", "place_id", "name", "address_components", "geometry"],
        });

        listenerRef.current = autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          if (place && selectRef.current) {
            const details = extractPlaceDetails(place);
            if (details) {
              selectRef.current(details);
            }
          }
        });

        autocompleteRef.current = autocomplete;
        setIsLoaded(true);
        setError(null);
        lastLanguageRef.current = language;
      }
    } catch (err) {
      console.warn("Google Places unavailable; manual location search remains enabled");
      setError(err instanceof Error ? err.message : "Failed to load Google Places");
      setIsLoaded(false);
    }
  }, [inputRef, language, extractPlaceDetails]);

  useEffect(() => {
    const recover = () => {
      setError("Google Places unavailable");
      setIsLoaded(false);
      if (listenerRef.current) {
        window.google?.maps?.event.removeListener(listenerRef.current);
        listenerRef.current = null;
      }
      const input = inputRef.current;
      if (input) {
        // The Google auth-error handler disables the host input asynchronously.
        // Reassert manual editing after that handler as well as immediately.
        const enable = () => {
          if (input.hasAttribute("disabled")) input.removeAttribute("disabled");
        };
        enable();
        const observer = new MutationObserver(enable);
        observer.observe(input, { attributes: true, attributeFilter: ["disabled"] });
        recoveryObserverRef.current?.disconnect();
        recoveryObserverRef.current = observer;
      }
    };
    window.addEventListener(FAILURE_EVENT, recover);
    if (sdkUnavailable) recover();
    return () => {
      window.removeEventListener(FAILURE_EVENT, recover);
      recoveryObserverRef.current?.disconnect();
    };
  }, [inputRef]);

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
