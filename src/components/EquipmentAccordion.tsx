/**
 * EquipmentAccordion → Cooking Methods (Step 2 Expansion — Phase 4)
 *
 * Filename retained for one release for import safety. Internal model now
 * reads from `src/data/cooking-methods/*`. Grouped by category, supports
 * custom entries, and shares conflict evaluation with PreferencesAccordion.
 *
 * ## Modification Guide
 * - **Add a method or category**: Update the registries — UI auto-renders.
 * - **Paywall**: `isPremium` lives on each item and mirrors `PREMIUM_DEVICES`.
 * - **Custom entries**: Stored separately via `customCookingMethods`; not
 *   gated by `PREMIUM_DEVICES`.
 */

import { useMemo, useState } from "react";
import { ChefHat, ChevronDown, ChevronRight, Crown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CustomChipInput } from "@/components/ui/CustomChipInput";
import { COOKING_METHOD_CATEGORIES } from "@/data/cooking-methods/categories";
import { COOKING_METHOD_ITEMS } from "@/data/cooking-methods/items";
import { evaluate } from "@/lib/conflictEngine";

// ── Legacy device data kept for the typical-equipment tooltip + paywall constants ──
export interface DeviceInfo {
  id: string;
  order: number;
  category: "Basic" | "Premium";
  typicalEquipment: string;
}

export const DEVICE_DATA: DeviceInfo[] = COOKING_METHOD_ITEMS.map((m, idx) => ({
  id: m.id,
  order: idx + 1,
  category: m.isPremium ? "Premium" : "Basic",
  typicalEquipment: "",
}));

export const DEVICES = COOKING_METHOD_ITEMS.map((m) => m.id);
export const PREMIUM_DEVICES = COOKING_METHOD_ITEMS.filter((m) => m.isPremium).map((m) => m.id);

interface EquipmentAccordionProps {
  selectedDevices: string[];
  onDevicesChange: (devices: string[]) => void;
  customCookingMethods?: string[];
  onCustomCookingMethodsChange?: (entries: string[]) => void;
  /** Pref selections from sibling PreferencesAccordion for cross-registry conflicts. */
  selectedPreferences?: string[];
  diningDate?: string;
}

export function EquipmentAccordion({
  selectedDevices,
  onDevicesChange,
  customCookingMethods = [],
  onCustomCookingMethodsChange,
  selectedPreferences = [],
  diningDate,
}: EquipmentAccordionProps) {
  const { t } = useLanguage();
  const cmT = (t as unknown as { cookingMethods?: Record<string, string> }).cookingMethods ?? {};
  const prefT = t.preferences as Record<string, string>;

  const [expanded, setExpanded] = useState(false);
  const [openCategory, setOpenCategory] = useState<string | null>(null);

  const conflictResult = useMemo(
    () => evaluate(selectedPreferences, selectedDevices, undefined, undefined, diningDate),
    [selectedPreferences, selectedDevices, diningDate]
  );

  const toggleDevice = (deviceId: string) => {
    if (conflictResult.disabled.has(deviceId) && !selectedDevices.includes(deviceId)) return;
    const next = selectedDevices.includes(deviceId)
      ? selectedDevices.filter((d) => d !== deviceId)
      : [...selectedDevices, deviceId];
    onDevicesChange(next);
  };

  const clearAll = () => onDevicesChange([]);

  const addCustom = (value: string) => {
    if (customCookingMethods.includes(value)) return;
    onCustomCookingMethodsChange?.([...customCookingMethods, value]);
  };
  const removeCustom = (value: string) =>
    onCustomCookingMethodsChange?.(customCookingMethods.filter((v) => v !== value));

  const getMethodLabel = (id: string): string => {
    const key = id as keyof typeof t.equipment;
    return t.equipment?.[key] || id;
  };

  const itemsByCategory = useMemo(() => {
    const map = new Map<string, typeof COOKING_METHOD_ITEMS>();
    for (const m of COOKING_METHOD_ITEMS) {
      const arr = map.get(m.categoryId) ?? [];
      arr.push(m);
      map.set(m.categoryId, arr);
    }
    return map;
  }, []);

  const activeCount = selectedDevices.length + customCookingMethods.length;

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 text-charcoal cursor-pointer w-full text-left"
      >
        <ChefHat className="w-4 h-4 text-gold" />
        <span className="text-sm font-medium">{t.form?.method || "Available Method"}</span>
        <span className="text-stone text-xs">
          {t.form?.equipmentOptional || "(optional)"}
          {activeCount > 0 && ` • ${activeCount} ${prefT?.selected || "selected"}`}
        </span>
        <ChevronDown
          className={cn(
            "w-4 h-4 text-stone ml-auto transition-transform duration-200",
            expanded && "rotate-180"
          )}
        />
      </button>

      {expanded && (
        <div className="pt-3 pl-6 animate-fade-up space-y-3">
          <div className="flex items-center justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearAll}
              className={cn(
                "text-xs text-stone hover:text-charcoal h-6 py-0 px-2 transition-opacity",
                activeCount > 0 ? "opacity-100" : "opacity-0 pointer-events-none"
              )}
            >
              {prefT?.clear || "Clear"}
            </Button>
          </div>

          <TooltipProvider delayDuration={200}>
            {COOKING_METHOD_CATEGORIES.map((category) => {
              const items = itemsByCategory.get(category.id) ?? [];
              const isOpen = openCategory === category.id;
              const subCount = items.filter((i) => selectedDevices.includes(i.id)).length;

              return (
                <div key={category.id} className="border border-stone/10 rounded-md">
                  <button
                    type="button"
                    onClick={() => setOpenCategory(isOpen ? null : category.id)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm text-charcoal hover:bg-stone-light/40"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-stone" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-stone" />
                    )}
                    <span className="font-medium">{cmT[category.id] ?? category.id}</span>
                    {subCount > 0 && (
                      <span className="ml-auto text-xs text-stone">
                        {subCount} {prefT?.selected ?? "selected"}
                      </span>
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-1 animate-fade-up">
                      <div className="flex flex-wrap gap-2">
                        {items.map((m) => {
                          const isSelected = selectedDevices.includes(m.id);
                          const isDisabled =
                            conflictResult.disabled.has(m.id) && !isSelected;
                          const hasWarning = conflictResult.warnings.some(
                            (w) => w.triggeredBy === m.id || w.conflictingWith.includes(m.id)
                          );
                          const introKey = `${m.id}Intro` as keyof typeof t.equipment;
                          const equipKey = `${m.id}Equip` as keyof typeof t.equipment;
                          const introduction = t.equipment?.[introKey] || m.id;
                          const equipment = t.equipment?.[equipKey] || "";

                          return (
                            <Tooltip key={m.id}>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => toggleDevice(m.id)}
                                  className={cn(
                                    "px-3 py-1.5 text-sm rounded-full border transition-all flex items-center gap-1.5",
                                    isSelected
                                      ? "bg-charcoal text-ivory border-charcoal"
                                      : "bg-ivory text-charcoal border-stone/30 hover:border-gold",
                                    isDisabled &&
                                      "opacity-40 cursor-not-allowed hover:border-stone/30"
                                  )}
                                  aria-pressed={isSelected}
                                >
                                  {m.isPremium && <Crown className="w-3 h-3 text-gold" />}
                                  {getMethodLabel(m.id)}
                                  {hasWarning && !isDisabled && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                                  )}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent
                                side="top"
                                className="max-w-xs p-3 bg-charcoal text-ivory border-charcoal"
                              >
                                <div className="space-y-2">
                                  <p className="text-sm">{introduction}</p>
                                  {equipment && (
                                    <p className="text-xs text-stone-light">
                                      <span className="font-medium">
                                        {t.equipment?.typicalEquipment}:
                                      </span>{" "}
                                      {equipment}
                                    </p>
                                  )}
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}

                        <CustomChipInput
                          addLabel={cmT.addCustom ?? "+ Custom"}
                          placeholder={cmT.customPlaceholder ?? "Type and press Enter"}
                          onAdd={addCustom}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </TooltipProvider>

          {customCookingMethods.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {customCookingMethods.map((entry) => (
                <button
                  key={`custom-${entry}`}
                  type="button"
                  onClick={() => removeCustom(entry)}
                  className="px-3 py-1.5 text-sm rounded-full border bg-charcoal/90 text-ivory border-charcoal flex items-center gap-1.5"
                >
                  {entry}
                  <X className="w-3 h-3" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
