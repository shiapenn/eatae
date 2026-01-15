import { useState, useEffect, useCallback } from "react";
import { Calendar, DollarSign, Users, Leaf, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocationInput } from "@/components/LocationInput";
import { SeasonalAtmosphereSelector } from "@/components/SeasonalAtmosphereSelector";
import { PreferencesAccordion } from "@/components/PreferencesAccordion";
import { EquipmentAccordion, PREMIUM_DEVICES } from "@/components/EquipmentAccordion";
import { UpgradeTriggerModal } from "@/components/UpgradeTriggerModal";
import { AuthModal } from "@/components/AuthModal";
import { MenuInput, CURRENCIES, LANGUAGES, detectCurrencyFromLocation, AtmosphereData } from "@/types/menu";
import { AtmosphereOption } from "@/data/lunisolarCalendar";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useUpgradeTriggers } from "@/hooks/useUpgradeTriggers";
import { useStripeSubscription } from "@/hooks/useStripeSubscription";
import { SubscriptionTier } from "@/types/subscription";

// Context for enhanced auth modal messaging
export interface SilentTriggerContext {
  hasComplexPreferences: boolean;
  preferenceCount: number;
  hasPremiumEquipment: boolean;
  premiumDevices: string[];
}

interface InputFormProps {
  onGenerate: (input: MenuInput) => void;
  initialInput?: MenuInput | null;
}

export function InputForm({ onGenerate, initialInput }: InputFormProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const subscription = useSubscription(user);
  const upgradeTriggers = useUpgradeTriggers();
  const { createCheckout } = useStripeSubscription(user);

  const [step, setStep] = useState(1);
  const [input, setInput] = useState<MenuInput>(
    initialInput || {
      location: "",
      date: "",
      budget: 100,
      currency: "USD",
      persons: 4,
      devices: [],
      specialIngredient: "",
      language: "en",
      atmosphere: "standard",
      allergens: [],
      restrictions: [],
    },
  );

  // Track silent triggers for unauthenticated users (enhanced auth modal)
  const [silentTriggerContext, setSilentTriggerContext] = useState<SilentTriggerContext>({
    hasComplexPreferences: false,
    preferenceCount: 0,
    hasPremiumEquipment: false,
    premiumDevices: [],
  });

  // State for showing auth modal with enhanced messaging
  const [showEnhancedAuthModal, setShowEnhancedAuthModal] = useState(false);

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

  // Auto-detect currency when location changes
  const handleLocationChange = (location: string) => {
    setInput((prev) => ({ ...prev, location }));

    // Try to detect currency from typed location
    const detectedCurrency = detectCurrencyFromLocation(location);
    if (detectedCurrency) {
      setInput((prev) => ({ ...prev, currency: detectedCurrency }));
    }
  };

  const handleCurrencyDetected = (currency: string) => {
    setInput((prev) => ({ ...prev, currency }));
  };

  const handleDevicesChange = (newDevices: string[]) => {
    const currentTier = subscription.subscription?.tier || "free";
    const isAuthenticated = !!user;
    const hasPremium = newDevices.some((d) => PREMIUM_DEVICES.includes(d));
    const premiumInSelection = newDevices.filter((d) => PREMIUM_DEVICES.includes(d));

    // For unauthenticated users: Allow selection but track for silent trigger
    if (!isAuthenticated) {
      setInput((prev) => ({ ...prev, devices: newDevices }));
      
      // Update silent trigger context for enhanced auth modal
      if (hasPremium) {
        setSilentTriggerContext((prev) => ({
          ...prev,
          hasPremiumEquipment: true,
          premiumDevices: premiumInSelection,
        }));
      }
      return;
    }

    // For authenticated free tier users: HARD BLOCK premium equipment
    if (currentTier === "free" && hasPremium) {
      // Remove premium devices from selection
      const filteredDevices = newDevices.filter((d) => !PREMIUM_DEVICES.includes(d));
      setInput((prev) => ({ ...prev, devices: filteredDevices }));
      
      // Trigger upgrade modal every time they try to select premium
      upgradeTriggers.triggerUpgrade("premium_equipment", {
        targetTier: "home_chef",
        equipmentCount: newDevices.length,
      });
      return;
    }

    // Paid tier users: Allow all selections
    setInput((prev) => ({ ...prev, devices: newDevices }));
  };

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
          }
        : undefined,
    }));
  };

  const handlePreferencesChange = useCallback(
    (allergens: string[], restrictions: string[]) => {
      const currentTier = subscription.subscription?.tier || "free";
      const isAuthenticated = !!user;
      const totalPrefs = allergens.length + restrictions.length;

      // For unauthenticated users: Allow selection but track for silent trigger
      if (!isAuthenticated) {
        setInput((prev) => ({ ...prev, allergens, restrictions }));
        
        // Update silent trigger context for enhanced auth modal
        if (totalPrefs >= 4) {
          setSilentTriggerContext((prev) => ({
            ...prev,
            hasComplexPreferences: true,
            preferenceCount: totalPrefs,
          }));
        }
        return;
      }

      // For authenticated free tier users: Check if limit is exceeded
      if (currentTier === "free" && totalPrefs >= 4) {
        // Trigger upgrade modal every time they exceed limit
        upgradeTriggers.triggerUpgrade("complex_preferences", {
          targetTier: "home_chef",
          preferenceCount: totalPrefs,
        });
        // Note: PreferencesAccordion will handle the hard block and prevent selection
        return;
      }

      // Update input for allowed selections
      setInput((prev) => ({ ...prev, allergens, restrictions }));
    },
    [subscription.subscription?.tier, user, upgradeTriggers],
  );

  // Handle upgrade from trigger modal
  const handleUpgradeFromTrigger = async (tier: SubscriptionTier, isAnnual: boolean) => {
    if (tier !== "free") {
      await createCheckout(tier, isAnnual ? "annual" : "monthly");
    }
  };

  const handleSubmit = () => {
    // Check menu generation limit before generating
    const currentTier = subscription.subscription?.tier || "free";

    // Only check limits for authenticated users with usage data
    if (user && subscription.usage && subscription.limits) {
      if (upgradeTriggers.checkMenuGenerationLimit(subscription.usage, subscription.limits, currentTier)) {
        upgradeTriggers.triggerUpgrade("menu_generation_limit", {
          targetTier: "home_chef",
          currentUsage: subscription.usage,
          currentLimit: subscription.limits.weeklyMenuLimit,
        });
        return;
      }
    }

    onGenerate(input);
  };

  const currencySymbol = CURRENCIES.find((c) => c.code === input.currency)?.symbol || "$";

  return (
    <section className="min-h-screen flex items-center justify-center px-4 sm:px-6 py-16 sm:py-20">
      <div className="w-full max-w-2xl">
        {/* Progress indicator */}
        <div className="flex items-center justify-center gap-3 sm:gap-4 mb-8 sm:mb-12">
          <div
            className={cn(
              "w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-sm font-medium transition-all",
              step >= 1 ? "bg-charcoal text-ivory" : "bg-stone-light text-stone",
            )}
          >
            1
          </div>
          <div className={cn("w-8 sm:w-12 h-px transition-all", step >= 2 ? "bg-charcoal" : "bg-stone-light")} />
          <div
            className={cn(
              "w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-sm font-medium transition-all",
              step >= 2 ? "bg-charcoal text-ivory" : "bg-stone-light text-stone",
            )}
          >
            2
          </div>
        </div>

        {/* Step 1: Essential inputs */}
        {step === 1 && (
          <div className="space-y-6 sm:space-y-8 opacity-0 animate-fade-up">
            <div className="text-center mb-6 sm:mb-8">
              <h2 className="text-2xl sm:text-3xl font-serif text-charcoal mb-2">{t.form.step1Title}</h2>
              <p className="text-stone text-sm">{t.form.step1Subtitle}</p>
            </div>

            {/* Location with geolocation */}
            <LocationInput
              value={input.location}
              onChange={handleLocationChange}
              onCurrencyDetected={handleCurrencyDetected}
            />

            {/* Date & Persons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="flex items-center gap-2 text-charcoal group cursor-help">
                  <Calendar className="w-4 h-4 text-gold" />
                  <span className="underline decoration-dotted decoration-stone/40 underline-offset-2">
                    {t.form.date}
                  </span>
                  <span className="hidden sm:inline opacity-0 group-hover:opacity-100 text-xs text-stone transition-opacity ml-1">
                    {"\u2014"} {t.form.dateHint}
                  </span>
                </Label>
                <div className="relative">
                  <Input
                    type="date"
                    value={input.date}
                    onChange={(e) => setInput((prev) => ({ ...prev, date: e.target.value }))}
                    className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  />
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
                  className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                />
              </div>
            </div>

            {/* Budget & Currency */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 items-end">
              <div className="col-span-2 sm:col-span-2 space-y-2">
                <Label className="flex items-center gap-2 text-charcoal">
                  <DollarSign className="w-4 h-4 text-gold" />
                  {t.form.budgetPerPerson}
                </Label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-stone">{currencySymbol}</span>
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={input.budget}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, "");
                      const num = parseInt(val) || 0;
                      setInput((prev) => ({ ...prev, budget: num }));
                    }}
                    onBlur={() => {
                      if (input.budget < 1) setInput((prev) => ({ ...prev, budget: 1 }));
                    }}
                    className="h-12 pl-10 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
                  />
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 space-y-2">
                <Label className="flex items-center gap-2 text-charcoal">
                  <DollarSign className="w-4 h-4 text-gold sm:opacity-0" />
                  {t.form.currency}
                </Label>
                <select
                  value={input.currency}
                  onChange={(e) => setInput((prev) => ({ ...prev, currency: e.target.value }))}
                  className="w-full h-12 px-3 rounded-md border border-stone/20 bg-ivory text-charcoal focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/20"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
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
              <h2 className="text-2xl sm:text-3xl font-serif text-charcoal mb-2">{t.form.step2Title}</h2>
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
                onChange={(e) => setInput((prev) => ({ ...prev, specialIngredient: e.target.value }))}
                className="h-12 bg-ivory border-stone/20 focus:border-gold focus:ring-gold/20"
              />
            </div>

            {/* Equipment Accordion */}
            <EquipmentAccordion selectedDevices={input.devices} onDevicesChange={handleDevicesChange} />

            {/* Preferences Accordion - Pass maxPreferences=3 for free tier authenticated users */}
            <PreferencesAccordion 
              onPreferencesChange={handlePreferencesChange}
              maxPreferences={user && (subscription.subscription?.tier || "free") === "free" ? 3 : -1}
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
                    onClick={() => setInput((prev) => ({ ...prev, language: lang.code as MenuInput["language"] }))}
                    className={cn(
                      "px-3 py-1.5 text-sm rounded-full border transition-all",
                      input.language === lang.code
                        ? "bg-charcoal text-ivory border-charcoal"
                        : "bg-ivory text-charcoal border-stone/30 hover:border-gold",
                    )}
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
                variant="minimal"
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

      {/* Upgrade Trigger Modal */}
      <UpgradeTriggerModal
        open={upgradeTriggers.showUpgradeModal}
        onOpenChange={(open) => !open && upgradeTriggers.closeUpgradeModal()}
        context={upgradeTriggers.triggerContext}
        message={upgradeTriggers.triggerMessage}
        currentTier={subscription.subscription?.tier || "free"}
        onUpgrade={handleUpgradeFromTrigger}
        isGuest={!user}
      />
    </section>
  );
}
