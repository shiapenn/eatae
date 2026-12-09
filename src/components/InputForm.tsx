import { useState, useEffect, useCallback, useRef, useMemo } from "react";

import { Calendar as CalendarIcon, Users, Leaf, Globe, Coins, Banknote } from "lucide-react";
import { chipVariants } from "@/components/ui/chip";
import { format, parseISO } from "date-fns";
import { formatDate } from "@/lib/localeFormat";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocationInput } from "@/components/LocationInput";
import { SeasonalAtmosphereSelector } from "@/components/SeasonalAtmosphereSelector";
import { PreferencesAccordion } from "@/components/PreferencesAccordion";
import { EquipmentAccordion, PREMIUM_DEVICES } from "@/components/EquipmentAccordion";
import { PaywallModal } from "@/components/pricing";
import { MenuInput, CURRENCIES, LANGUAGES } from "@/types/menu";
import { detectCurrencyFromLocation } from "@/config/currencyDirectory";
import { AtmosphereOption } from "@/data/cultural-events";
import { getBudgetConfigForCurrency } from "@/config/budgetLimits";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useUpgradeTriggers } from "@/hooks/useUpgradeTriggers";
import { useNavigate } from "react-router-dom";
import { SubscriptionTier } from "@/types/subscription";

interface InputFormProps {
  onGenerate: (input: MenuInput) => void;
  initialInput?: MenuInput | null;
}

export function InputForm({ onGenerate, initialInput }: InputFormProps) {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const subscription = useSubscription(user);
  const upgradeTriggers = useUpgradeTriggers();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [input, setInput] = useState<MenuInput>(
    initialInput || {
      location: "",
      date: "",
      budget: 20,
      currency: "USD",
      persons: 3,
      devices: [],
      cookingMethods: [],
      customCookingMethods: [],
      specialIngredient: "",
      language: "en",
      atmosphere: "standard",
      allergens: [],
      restrictions: [],
      preferencesByCategory: {},
      customPreferences: {},
    }
  );

  // Set default date to next Saturday if not provided
  useEffect(() => {
    if (!initialInput?.date) {
      const today = new Date();
      const daysUntilSaturday = (6 - today.getDay() + 7) % 7 || 7;
      const nextSaturday = new Date(today);
      nextSaturday.setDate(today.getDate() + daysUntilSaturday);
      setInput((prev) => ({
        ...prev,
        date: nextSaturday.toISOString().split("T")[0],
      }));
    }
  }, [initialInput]);

  // Track whether the user has manually edited the budget or currency
  const budgetTouchedRef = useRef(!!initialInput);
  const currencyTouchedRef = useRef(false);
  const [unsupportedCurrency, setUnsupportedCurrency] = useState<string | null>(null);

  // Auto-detect currency when location changes
  const handleLocationChange = (location: string) => {
    setInput((prev) => ({ ...prev, location }));
    setUnsupportedCurrency(null);

    if (currencyTouchedRef.current) return;

    // Try to detect currency from typed location
    const detectedCurrency = detectCurrencyFromLocation(location);
    if (detectedCurrency) {
      const config = getBudgetConfigForCurrency(detectedCurrency);
      setInput((prev) => ({
        ...prev,
        currency: detectedCurrency,
        ...(!budgetTouchedRef.current ? { budget: config.default } : {}),
      }));
    }
  };

  const handleCurrencyDetected = (currency: string) => {
    setUnsupportedCurrency(null);
    if (currencyTouchedRef.current) return;
    const config = getBudgetConfigForCurrency(currency);
    setInput((prev) => ({
      ...prev,
      currency,
      ...(!budgetTouchedRef.current ? { budget: config.default } : {}),
    }));
  };

  const handleCookingMethodsChange = (newMethods: string[]) => {
    const currentTier = subscription.subscription?.tier || "free";
    const isAuthenticated = !!user;
    const hasPremium = newMethods.some((d) => PREMIUM_DEVICES.includes(d));

    // For unauthenticated users OR free tier: HARD BLOCK premium equipment
    if ((!isAuthenticated || currentTier === "free") && hasPremium) {
      const filtered = newMethods.filter((d) => !PREMIUM_DEVICES.includes(d));
      setInput((prev) => ({ ...prev, devices: filtered, cookingMethods: filtered }));
      upgradeTriggers.triggerUpgrade("premium_equipment", {
        targetTier: "home_chef",
        equipmentCount: newMethods.length,
      });
      return;
    }

    // Mirror to legacy `devices` for backward compatibility.
    setInput((prev) => ({ ...prev, devices: newMethods, cookingMethods: newMethods }));
  };

  const handleCustomCookingMethodsChange = useCallback((entries: string[]) => {
    setInput((prev) => ({ ...prev, customCookingMethods: entries }));
  }, []);

  const handleAtmosphereChange = (value: string, option?: AtmosphereOption) => {
    setInput((prev) => ({
      ...prev,
      atmosphere: value,
      atmosphereData: option
        ? {
            id: option.id,
            name: option.name,
            nameCn: option.nameCn,
            motif: option.motif,
            colorAccent: option.colorAccent,
            visualIdentity: option.visualIdentity,
          }
        : undefined,
    }));
  };

  const handlePreferencesChange = useCallback(
    (byCategory: Record<string, string[]>, custom: Record<string, string[]>) => {
      // Derive legacy aliases for backward compatibility with saved menus + edge fallback.
      const allergens = byCategory["allergens"] ?? [];
      const restrictions: string[] = [];
      for (const [cat, ids] of Object.entries(byCategory)) {
        if (cat === "allergens") continue;
        restrictions.push(...ids);
      }
      const ethicalDiet = byCategory["ethicalLifestyleDiets"]?.[0];
      const spiceTolerance = byCategory["spiceTolerance"]?.[0];
      setInput((prev) => ({
        ...prev,
        allergens,
        restrictions,
        preferencesByCategory: byCategory,
        customPreferences: custom,
        ethicalDiet,
        spiceTolerance,
      }));
    },
    []
  );

  const totalActivePrefs = useMemo(() => {
    const byCat = input.preferencesByCategory ?? {};
    const custom = input.customPreferences ?? {};
    return (
      Object.values(byCat).reduce((n, ids) => n + ids.length, 0) +
      Object.values(custom).reduce((n, ids) => n + ids.length, 0)
    );
  }, [input.preferencesByCategory, input.customPreferences]);

  const handlePreferenceLimitExceeded = useCallback(() => {
    const currentTier = subscription.subscription?.tier || "free";
    if (!user || currentTier === "free") {
      upgradeTriggers.triggerUpgrade("complex_preferences", {
        targetTier: "home_chef",
        preferenceCount: totalActivePrefs,
      });
    }
  }, [user, subscription.subscription?.tier, upgradeTriggers, totalActivePrefs]);

  // Handle upgrade from trigger modal
  const handleUpgradeFromTrigger = (_tier: SubscriptionTier, _isAnnual: boolean) =>
    navigate("/pricing");

  const handleSubmit = () => {
    // Check menu generation limit before generating
    const currentTier = subscription.subscription?.tier || "free";

    // Only check limits for authenticated users with usage data
    if (user && subscription.usage && subscription.limits) {
      if (
        upgradeTriggers.checkMenuGenerationLimit(
          subscription.usage,
          subscription.limits,
          currentTier
        )
      ) {
        const targetTier = upgradeTriggers.getTargetTier("menu_generation_limit", currentTier);
        upgradeTriggers.triggerUpgrade("menu_generation_limit", {
          targetTier,
          currentUsage: subscription.usage,
          currentLimit: subscription.limits.weeklyMenuLimit,
        });
        return;
      }
    }

    // Mirror the server's free-tier option rule so users see the upgrade prompt
    // instead of a rejected request (server remains the authority).
    if (currentTier === "free") {
      const methods = input.cookingMethods ?? input.devices ?? [];
      if (methods.some((d) => PREMIUM_DEVICES.includes(d))) {
        upgradeTriggers.triggerUpgrade("premium_equipment", {
          targetTier: "home_chef",
          equipmentCount: methods.length,
        });
        return;
      }
      if ((input.customCookingMethods?.length ?? 0) > 0 || totalActivePrefs > 3) {
        handlePreferenceLimitExceeded();
        return;
      }
    }

    onGenerate(input);
  };

  const currencySymbol = CURRENCIES.find((c) => c.code === input.currency)?.symbol || "$";

  return (
    <section className="min-h-screen min-h-screen-dvh flex items-center justify-center px-4 sm:px-6 py-16 sm:py-20">
      <div className="w-full max-w-2xl">
        {/* Progress indicator */}
        <div className="flex items-center justify-center gap-3 sm:gap-4 mb-8 sm:mb-12">
          <div
            className={cn(
              "w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-sm font-medium transition-control",
              step >= 1 ? "bg-charcoal text-ivory" : "bg-stone-light text-stone"
            )}
          >
            1
          </div>
          <div
            className={cn(
              "w-8 sm:w-12 h-px transition-colors duration-base motion-reduce:transition-none",
              step >= 2 ? "bg-charcoal" : "bg-stone-light"
            )}
          />
          <div
            className={cn(
              "w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-sm font-medium transition-control",
              step >= 2 ? "bg-charcoal text-ivory" : "bg-stone-light text-stone"
            )}
          >
            2
          </div>
        </div>

        {/* Step 1: Essential inputs */}
        {step === 1 && (
          <div className="flex flex-col gap-y-8 opacity-0 animate-fade-up">
            <div className="text-center">
              <h2 className="text-2xl sm:text-3xl font-serif text-charcoal mb-2">
                {t.form.step1Title}
              </h2>
              <p className="text-stone text-sm">{t.form.step1Subtitle}</p>
            </div>

            {/* Location with geolocation */}
            <LocationInput
              value={input.location}
              onChange={handleLocationChange}
              onCurrencyDetected={handleCurrencyDetected}
              onUnsupportedCurrency={setUnsupportedCurrency}
            />

            {/* Date & Persons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-charcoal group cursor-help">
                  <CalendarIcon className="w-4 h-4 text-gold" />
                  <span className="underline decoration-dotted decoration-stone/40 underline-offset-2">
                    {t.form.date}
                  </span>
                  <span className="hidden sm:inline opacity-0 group-hover:opacity-100 text-xs text-stone transition-opacity ml-1">
                    {"\u2014"} {t.form.dateHint}
                  </span>
                </Label>
                <div className="relative">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "h-12 w-full justify-start text-left font-normal bg-ivory hover:bg-ivory text-charcoal",
                          !input.date && "text-stone"
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4 text-gold" />
                        {input.date ? formatDate(input.date, language) : <span>{t.form.date}</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={input.date ? parseISO(input.date) : undefined}
                        onSelect={(d) => {
                          if (d) setInput((prev) => ({ ...prev, date: format(d, "yyyy-MM-dd") }));
                        }}
                        initialFocus
                        className={cn("p-3 pointer-events-auto")}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-charcoal">
                  <Users className="w-4 h-4 text-gold" />
                  {t.form.guests}
                </Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  value={input.persons}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, "");
                    const num = parseInt(val) || 0;
                    setInput((prev) => ({ ...prev, persons: Math.min(500, Math.max(0, num)) }));
                  }}
                  onBlur={() => {
                    if (input.persons < 1) setInput((prev) => ({ ...prev, persons: 1 }));
                  }}
                  className="h-12 bg-ivory"
                />
              </div>
            </div>

            {/* Budget & Currency */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-charcoal">
                  <Coins className="w-4 h-4 text-gold" />
                  {t.form.budgetPerPerson}
                </Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-start pl-4 pr-2 min-w-[3.5rem] text-stone font-medium tabular-nums">
                    {currencySymbol}
                  </span>
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={input.budget}
                    onChange={(e) => {
                      budgetTouchedRef.current = true;
                      const val = e.target.value.replace(/\D/g, "");
                      const num = parseInt(val) || 0;
                      setInput((prev) => ({ ...prev, budget: num }));
                    }}
                    onBlur={() => {
                      const config = getBudgetConfigForCurrency(input.currency);
                      if (input.budget < config.min)
                        setInput((prev) => ({ ...prev, budget: config.min }));
                      if (input.budget > config.max)
                        setInput((prev) => ({ ...prev, budget: config.max }));
                    }}
                    className="h-12 pl-[3.75rem] pr-3 w-full text-right tabular-nums bg-ivory"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-charcoal">
                  <Banknote className="w-4 h-4 text-gold" />
                  {t.form.currency}
                </Label>
                <Select
                  value={input.currency}
                  onValueChange={(v) => {
                    currencyTouchedRef.current = true;
                    setUnsupportedCurrency(null);
                    setInput((prev) => ({ ...prev, currency: v }));
                  }}
                >
                  <SelectTrigger
                    aria-describedby={
                      unsupportedCurrency ? "currency-unsupported-notice" : undefined
                    }
                    className="h-12 w-full bg-ivory text-charcoal"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {CURRENCIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.code} – {c.symbol} {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {unsupportedCurrency && (
                  <p id="currency-unsupported-notice" role="status" className="text-xs text-stone">
                    {t.locationInput.unsupportedCurrency
                      .replace("{detected}", unsupportedCurrency)
                      .replace("{current}", input.currency)}
                  </p>
                )}
              </div>
            </div>

            <div className="pt-4">
              <Button
                variant="hero"
                size="lg"
                className="w-full"
                onClick={() => setStep(2)}
                disabled={!input.location || !input.date}
              >
                {t.form.continue}
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Progressive inputs */}
        {step === 2 && (
          <div className="space-y-6 sm:space-y-8 opacity-0 animate-fade-up">
            <div className="text-center mb-6 sm:mb-8">
              <h2 className="text-2xl sm:text-3xl font-serif text-charcoal mb-2">
                {t.form.step2Title}
              </h2>
              <p className="text-stone text-sm">{t.form.step2Subtitle}</p>
            </div>

            {/* Special Ingredient */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-charcoal flex-wrap">
                <Leaf className="w-4 h-4 text-gold" />
                <span>{t.form.featureIngredient}</span>
                <span className="text-stone text-xs">{t.form.featureIngredientOptional}</span>
              </Label>
              <Input
                placeholder={t.form.featureIngredientPlaceholder}
                value={input.specialIngredient}
                onChange={(e) =>
                  setInput((prev) => ({ ...prev, specialIngredient: e.target.value }))
                }
                className="h-12 bg-ivory"
              />
            </div>

            {/* Cooking Methods Accordion */}
            <EquipmentAccordion
              selectedDevices={input.cookingMethods ?? input.devices}
              onDevicesChange={handleCookingMethodsChange}
              customCookingMethods={input.customCookingMethods}
              onCustomCookingMethodsChange={handleCustomCookingMethodsChange}
              selectedPreferences={Object.values(input.preferencesByCategory ?? {}).flat()}
              diningDate={input.date}
            />

            {/* Preferences Accordion */}
            <PreferencesAccordion
              onPreferencesChange={handlePreferencesChange}
              maxPreferences={
                !user || (subscription.subscription?.tier || "free") === "free" ? 3 : -1
              }
              onLimitExceeded={handlePreferenceLimitExceeded}
              selectedCookingMethods={input.cookingMethods ?? input.devices}
              diningDate={input.date}
            />

            {/* Language */}
            <div className="space-y-3">
              <Label className="flex items-center gap-2 text-charcoal">
                <Globe className="w-4 h-4 text-gold" />
                {t.form.menuLanguage}
              </Label>
              <div className="flex flex-wrap gap-2">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    onClick={() =>
                      setInput((prev) => ({
                        ...prev,
                        language: lang.code as MenuInput["language"],
                      }))
                    }
                    className={chipVariants({ selected: input.language === lang.code })}
                  >
                    {t.menuLanguages[lang.code as keyof typeof t.menuLanguages]}
                  </button>
                ))}
              </div>
            </div>

            {/* Seasonal Atmosphere Selector */}
            <SeasonalAtmosphereSelector
              date={input.date}
              value={input.atmosphere || "standard"}
              onChange={handleAtmosphereChange}
            />

            <div className="flex flex-col sm:flex-row gap-3 pt-4">
              <Button
                variant="outline"
                size="lg"
                onClick={() => setStep(1)}
                className="font-serif order-2 sm:order-1 h-12 md:h-14"
              >
                {t.form.back}
              </Button>
              <Button
                variant="hero"
                size="lg"
                className="flex-1 order-1 sm:order-2 h-12 md:h-14 text-base sm:text-lg"
                onClick={handleSubmit}
              >
                {t.form.generateMenu}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Paywall Modal */}
      <PaywallModal
        open={upgradeTriggers.showUpgradeModal}
        onOpenChange={(open) => !open && upgradeTriggers.closeUpgradeModal()}
        triggerId={upgradeTriggers.triggerContext?.type}
        currentTier={subscription.subscription?.tier || "free"}
        targetTier={upgradeTriggers.triggerContext?.targetTier || "home_chef"}
        onUpgradeSubscription={handleUpgradeFromTrigger}
      />
    </section>
  );
}
