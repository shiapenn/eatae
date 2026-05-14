// Bilingual Nominatim location search with IME (Pinyin) composition support.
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
  const defaults = language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN;

  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>(defaults);
  const [isSearching, setIsSearching] = useState(false);

  const searchAbortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);
  const isComposingRef = useRef(false);
  const pendingSearchRef = useRef<string | null>(null);

  // Refresh defaults when language flips and we are in fallback mode.
  useEffect(() => {
    if (enabled) {
      setSuggestions(language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
    }
  }, [language, enabled]);

  const performSearch = useCallback(
    async (query: string) => {
      const fallback = language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN;
      if (!query) {
        setSuggestions(fallback);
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
        setSuggestions(results.length ? results : fallback);
      } catch {
        setSuggestions(fallback);
      } finally {
        setIsSearching(false);
      }
    },
    [language]
  );

  // Debounced fallback search.
  useEffect(() => {
    if (!enabled || !showSuggestions) return;

    const q = value.trim();

    if (pendingSearchRef.current !== null) {
      const searchQuery = pendingSearchRef.current;
      pendingSearchRef.current = null;
      performSearch(searchQuery);
      return;
    }

    if (debounceRef.current) window.clearTimeout(debounceRef.current);

    if (!q) {
      setSuggestions(language === "zh" ? DEFAULT_SUGGESTIONS_ZH : DEFAULT_SUGGESTIONS_EN);
      return;
    }

    debounceRef.current = window.setTimeout(() => {
      if (!isComposingRef.current) {
        performSearch(q);
      }
    }, 300);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [value, showSuggestions, enabled, performSearch, language]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    onChange(newValue);
    if (enabled) {
      // Keep the panel open while typing or clearing so default suggestions stay visible.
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
    if (enabled && finalValue.trim()) {
      setShowSuggestions(true);
      pendingSearchRef.current = finalValue.trim();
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
    handleInputChange,
    handleCompositionStart,
    handleCompositionUpdate,
    handleCompositionEnd,
  };
}
