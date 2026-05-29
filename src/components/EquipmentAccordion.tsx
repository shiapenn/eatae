/**
 * EquipmentAccordion → Cooking Methods (Step 2 Expansion — Phase 4)
 *
 * ## Modification Guide
 * - **Add a method or category**: Update the registries — UI auto-renders.
 * - **Paywall**: `isPremium` lives on each item and mirrors `PREMIUM_DEVICES`.
 * - **Custom entries**: Stored per category in local state for "Clear by
 *   category" parity with PreferencesAccordion. The parent receives a flat
 *   `string[]` to keep the Edge Function contract unchanged.
 * - **Clear interaction**: Per-category Clear button (mirrors PreferencesAccordion).
 */

import { useCallback, useMemo, useState } from "react";
import { ChefHat, ChevronDown, ChevronRight, Crown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CustomChipInput } from "@/components/ui/CustomChipInput";
import { COOKING_METHOD_CATEGORIES } from "@/data/cooking-methods/categories";
import { COOKING_METHOD_ITEMS } from "@/data/cooking-methods/items";
import { evaluate } from "@/lib/conflictEngine";

// ── Legacy device data kept for paywall constants and external callers ──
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

// O(1) lookup: itemId → categoryId
const ITEM_TO_CATEGORY = new Map(COOKING_METHOD_ITEMS.map((m) => [m.id, m.categoryId]));

interface EquipmentAccordionProps {
  selectedDevices: string[];
  onDevicesChange: (devices: string[]) => void;
  customCookingMethods?: string[];
  onCustomCookingMethodsChange?: (entries: string[]) => void;
  /** Pref selections from sibling PreferencesAccordion for cross-registry conflicts. */
  selectedPreferences?: string[];
  diningDate?: string;
}

/** Shared chip class — keeps EquipmentAccordion + PreferencesAccordion in lockstep. */
const chipBase =
  "px-3 py-1.5 text-sm rounded-full border transition-all flex items-center gap-1.5";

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

  // Per-category custom buckets. The parent only sees a flat array
  // (legacy contract); we partition locally for Clear-by-category UX.
  // Initial hydration: any incoming flat entries land in the "other" bucket.
  const [customByCat, setCustomByCat] = useState<Record<string, string[]>>(() =>
    customCookingMethods.length > 0 ? ({ other: [...customCookingMethods] } as Record<string, string[]>) : {}
  );


  const flushCustom = useCallback(
    (next: Record<string, string[]>) => {
      setCustomByCat(next);
      onCustomCookingMethodsChange?.(Object.values(next).flat());
    },
    [onCustomCookingMethodsChange]
  );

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

  const clearCategory = (categoryId: string) => {
    // Drop canonical selections that belong to this category.
    const next = selectedDevices.filter((id) => ITEM_TO_CATEGORY.get(id) !== categoryId);
    if (next.length !== selectedDevices.length) onDevicesChange(next);
    // Drop custom entries bucketed under this category.
    if (customByCat[categoryId]?.length) {
      const { [categoryId]: _drop, ...rest } = customByCat;
      flushCustom(rest);
    }
  };

  const addCustom = (categoryId: string, value: string) => {
    const list = customByCat[categoryId] ?? [];
    if (list.includes(value)) return;
    flushCustom({ ...customByCat, [categoryId]: [...list, value] });
  };

  const removeCustom = (categoryId: string, value: string) => {
    const list = (customByCat[categoryId] ?? []).filter((v) => v !== value);
    const next = { ...customByCat };
    if (list.length === 0) delete next[categoryId];
    else next[categoryId] = list;
    flushCustom(next);
  };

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

  const activeCount =
    selectedDevices.length + Object.values(customByCat).reduce((n, a) => n + a.length, 0);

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
          <TooltipProvider delayDuration={200}>
            {COOKING_METHOD_CATEGORIES.map((category) => {
              const items = itemsByCategory.get(category.id) ?? [];
              const isOpen = openCategory === category.id;
              const customs = customByCat[category.id] ?? [];
              const canonicalCount = items.filter((i) => selectedDevices.includes(i.id)).length;
              const subCount = canonicalCount + customs.length;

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
                    <div className="px-3 pb-3 pt-1 space-y-2 animate-fade-up">
                      {subCount > 0 && (
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => clearCategory(category.id)}
                            className="text-xs text-stone hover:text-charcoal h-6 py-0 px-2"
                          >
                            {prefT?.clear ?? "Clear"}
                          </Button>
                        </div>
                      )}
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
                                    chipBase,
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
                                    <p className="text-xs text-ivory/80">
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

                        {customs.map((entry) => (
                          <button
                            key={`custom-${category.id}-${entry}`}
                            type="button"
                            onClick={() => removeCustom(category.id, entry)}
                            className={cn(
                              chipBase,
                              "bg-charcoal text-ivory border-charcoal"
                            )}
                          >
                            {entry}
                            <X className="w-3 h-3" />
                          </button>
                        ))}

                        <CustomChipInput
                          addLabel={cmT.addCustom ?? "+ Custom"}
                          placeholder={cmT.customPlaceholder ?? "Type and press Enter"}
                          onAdd={(v) => addCustom(category.id, v)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </TooltipProvider>
        </div>
      )}
    </div>
  );
}
