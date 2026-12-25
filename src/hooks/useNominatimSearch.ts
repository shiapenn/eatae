// Bilingual Nominatim location search with offline default city filtering and
// explicit-submit network search (OSMF Nominatim Usage Policy compliant: zero
// automatic keystroke auto-complete requests).
// Extracted from LocationInput.tsx to keep that component focused on UI.

import { useCallback, useEffect, useRef, useState } from "react";
import { LocationSuggestion, searchLocationSuggestions } from "@/lib/locationCurrency";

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

function getDefaultSuggestions(language: string): LocationSuggestion[] {
  return language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN;
}

function filterDefaultSuggestions(query: string, language: string): LocationSuggestion[] {
  const defaults = getDefaultSuggestions(language);
  const normalized = query.trim().toLowerCase();
  if (!normalized) return defaults;
  return defaults.filter((item) => item.label.toLowerCase().includes(normalized));
}

interface UseNominatimSearchOptions {
  value: string;
  language: string;
  enabled: boolean;
  onChange: (next: string) => void;
}

export interface UseNominatimSearchReturn {
  suggestions: LocationSuggestion[];
  setSuggestions: React.Dispatch<React.SetStateAction<LocationSuggestion[]>>;
  showSuggestions: boolean;
  setShowSuggestions: (next: boolean) => void;
  isSearching: boolean;
  triggerSearch: () => Promise<void>;
  handleInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCompositionStart: () => void;
  handleCompositionUpdate: () => void;
  handleCompositionEnd: (e: React.CompositionEvent<HTMLInputElement>) => void;
}

export function useNominatimSearch({
  value,
  language,
  enabled,
  onChange,
}: UseNominatimSearchOptions): UseNominatimSearchReturn {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>(() =>
    filterDefaultSuggestions(value, language)
  );
  const [isSearching, setIsSearching] = useState(false);

  const searchAbortRef = useRef<AbortController | null>(null);
  const isComposingRef = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  // Abort any in-flight explicit search on unmount.
  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  // Refresh offline filtered defaults when language flips or fallback activates.
  useEffect(() => {
    if (enabled) {
      setSuggestions(filterDefaultSuggestions(valueRef.current, language));
    }
  }, [language, enabled]);

  // Reset to full default city list whenever input is cleared externally (e.g. Clear button).
  useEffect(() => {
    if (!enabled) return;
    if (!value.trim()) {
      searchAbortRef.current?.abort();
      setIsSearching(false);
      setSuggestions(getDefaultSuggestions(language));
    }
  }, [value, language, enabled]);

  // Explicit user-triggered Nominatim lookup (Enter key or Search button only).
  const triggerSearch = useCallback(async () => {
    if (!enabled || isComposingRef.current) return;

    const query = value.trim();
    const defaults = getDefaultSuggestions(language);
    setShowSuggestions(true);

    if (!query) {
      setSuggestions(defaults);
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    try {
      setIsSearching(true);
      const results = await searchLocationSuggestions(query, {
        limit: 6,
        signal: controller.signal,
        language,
      });
      if (controller.signal.aborted) return;
      if (results.length > 0) {
        setSuggestions(results);
      } else {
        const offlineMatches = filterDefaultSuggestions(query, language);
        setSuggestions(offlineMatches.length > 0 ? offlineMatches : defaults);
      }
    } catch {
      if (controller.signal.aborted) return;
      const offlineMatches = filterDefaultSuggestions(query, language);
      setSuggestions(offlineMatches.length > 0 ? offlineMatches : defaults);
    } finally {
      if (!controller.signal.aborted) {
        setIsSearching(false);
      }
    }
  }, [enabled, value, language]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    onChange(newValue);
    if (enabled) {
      searchAbortRef.current?.abort();
      setIsSearching(false);
      // Filter local bilingual city defaults offline while typing (zero network calls).
      setSuggestions(filterDefaultSuggestions(newValue, language));
      setShowSuggestions(true);
    }
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionUpdate = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    const finalValue = e.currentTarget.value;
    onChange(finalValue);
    if (enabled) {
      searchAbortRef.current?.abort();
      setIsSearching(false);
      // Offline filter only — never trigger automatic Nominatim HTTP calls on compositionEnd.
      setSuggestions(filterDefaultSuggestions(finalValue, language));
      setShowSuggestions(true);
      return;
    }
    setTimeout(() => {
      const target = e.currentTarget as HTMLInputElement | null;
      if (target) {
        const inputEvent = new Event("input", { bubbles: true });
        target.dispatchEvent(inputEvent);
      }
    }, 0);
  };

  return {
    suggestions,
    setSuggestions,
    showSuggestions,
    setShowSuggestions,
    isSearching,
    triggerSearch,
    handleInputChange,
    handleCompositionStart,
    handleCompositionUpdate,
    handleCompositionEnd,
  };
}
