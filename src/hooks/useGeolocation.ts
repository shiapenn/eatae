// Browser geolocation + reverse geocoding flow with permission gating.
// Extracted from LocationInput.tsx.

import { useEffect, useState } from "react";
import { getCurrencyForCountry } from "@/lib/locationCurrency";
import type { SelectedLocation } from "@/components/LocationInput";

interface UseGeolocationOptions {
  language: string;
  value: string;
  onChange: (value: string) => void;
  onCurrencyDetected?: (currency: string) => void;
  onLocationResolved?: (location: SelectedLocation) => void;
}

export interface UseGeolocationReturn {
  isLocating: boolean;
  showPermissionDialog: boolean;
  setShowPermissionDialog: (open: boolean) => void;
  handleGeolocation: () => Promise<void>;
  handleDeclineGeolocation: () => void;
}

const STORAGE_KEY = "eatae-location-asked";

export function useGeolocation({
  language,
  value,
  onChange,
  onCurrencyDetected,
  onLocationResolved,
}: UseGeolocationOptions): UseGeolocationReturn {
  const [showPermissionDialog, setShowPermissionDialog] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  useEffect(() => {
    const hasAsked = sessionStorage.getItem(STORAGE_KEY);
    if (!hasAsked && !value) {
      setShowPermissionDialog(true);
    }
  }, [value]);

  const handleGeolocation = async () => {
    setShowPermissionDialog(false);
    sessionStorage.setItem(STORAGE_KEY, "true");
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

      onLocationResolved?.({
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
    sessionStorage.setItem(STORAGE_KEY, "true");
  };

  return {
    isLocating,
    showPermissionDialog,
    setShowPermissionDialog,
    handleGeolocation,
    handleDeclineGeolocation,
  };
}
