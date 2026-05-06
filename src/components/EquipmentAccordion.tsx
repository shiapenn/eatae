import { useState } from "react";
import { ChefHat, ChevronDown, Crown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// Device data with order, category, and equipment
export interface DeviceInfo {
  id: string;
  order: number;
  category: "Basic" | "Premium";
  typicalEquipment: string;
}

export const DEVICE_DATA: DeviceInfo[] = [
  { id: "stir-frying", order: 1, category: "Basic", typicalEquipment: "Wok, Stir-fry Pan" },
  { id: "boiling", order: 2, category: "Basic", typicalEquipment: "Pot, Saucepan" },
  { id: "steaming", order: 3, category: "Basic", typicalEquipment: "Steamer, Bamboo Steamer" },
  { id: "pan-frying", order: 4, category: "Basic", typicalEquipment: "Frying Pan, Skillet" },
  { id: "simmering", order: 5, category: "Basic", typicalEquipment: "Pot, Saucepan" },
  { id: "roasting", order: 6, category: "Basic", typicalEquipment: "Roasting Pan, Oven" },
  { id: "baking", order: 7, category: "Basic", typicalEquipment: "Oven, Baking Tray" },
  { id: "deep-frying", order: 8, category: "Basic", typicalEquipment: "Deep Fryer, Heavy Pot" },
  { id: "sauteing", order: 9, category: "Basic", typicalEquipment: "Skillet, Frying Pan" },
  { id: "shallow-fry", order: 10, category: "Basic", typicalEquipment: "Frying Pan, Skillet" },
  { id: "grilling", order: 11, category: "Basic", typicalEquipment: "Grill, Skewers" },
  { id: "gratin", order: 12, category: "Basic", typicalEquipment: "Baking Dish, Oven" },
  { id: "braising", order: 13, category: "Basic", typicalEquipment: "Dutch Oven, Braising Pan" },
  {
    id: "pressure-cooking",
    order: 14,
    category: "Basic",
    typicalEquipment: "Pressure Cooker, Instant Pot",
  },
  { id: "slow-cooking", order: 15, category: "Basic", typicalEquipment: "Slow Cooker, Crockpot" },
  { id: "poaching", order: 16, category: "Basic", typicalEquipment: "Poaching Pan, Shallow Pan" },
  { id: "blanching", order: 17, category: "Basic", typicalEquipment: "Pot, Ice Bath" },
  { id: "microwaving", order: 18, category: "Basic", typicalEquipment: "Microwave Oven" },
  { id: "convection-cooking", order: 19, category: "Basic", typicalEquipment: "Convection Oven" },
  {
    id: "induction-cooking",
    order: 20,
    category: "Basic",
    typicalEquipment: "Induction Cooktop, Magnetic Pans",
  },
  {
    id: "en-papillote",
    order: 21,
    category: "Basic",
    typicalEquipment: "Parchment Paper, Baking Sheet",
  },
  { id: "broiling", order: 22, category: "Basic", typicalEquipment: "Broiler, Oven" },
  {
    id: "rice-sushi-prep",
    order: 23,
    category: "Premium",
    typicalEquipment: "Rice Cooker, Bamboo Mat",
  },
  { id: "tempura", order: 24, category: "Premium", typicalEquipment: "Deep Fryer, Thermometer" },
  { id: "tostada", order: 25, category: "Basic", typicalEquipment: "Frying Pan, Baking Sheet" },
  { id: "coconut-milk-stew", order: 26, category: "Basic", typicalEquipment: "Pot, Stew Pot" },
  { id: "wok-cooking", order: 27, category: "Basic", typicalEquipment: "Wok" },
  { id: "char-grill", order: 28, category: "Basic", typicalEquipment: "Charcoal Grill, Grate" },
  { id: "asado", order: 29, category: "Premium", typicalEquipment: "Grill, Asado Pit" },
  { id: "claypot-cooking", order: 30, category: "Premium", typicalEquipment: "Clay Pot" },
  { id: "fermentation", order: 31, category: "Premium", typicalEquipment: "Fermentation Jar" },
  {
    id: "canning-pickling",
    order: 32,
    category: "Premium",
    typicalEquipment: "Canning Jars, Pressure Canner",
  },
  { id: "cold-brew", order: 33, category: "Basic", typicalEquipment: "Cold Brew Maker, Jar" },
  { id: "smoking-hot", order: 34, category: "Premium", typicalEquipment: "Smoker" },
  { id: "smoking-cold", order: 35, category: "Premium", typicalEquipment: "Cold Smoke Generator" },
  { id: "sous-vide", order: 36, category: "Premium", typicalEquipment: "Immersion Circulator" },
  { id: "flambe", order: 37, category: "Premium", typicalEquipment: "Flame-safe Pan, Lighter" },
  {
    id: "rotisserie-cooking",
    order: 38,
    category: "Premium",
    typicalEquipment: "Rotisserie Grill",
  },
  { id: "shawarma", order: 39, category: "Premium", typicalEquipment: "Vertical Spit" },
  { id: "tandoori", order: 40, category: "Premium", typicalEquipment: "Tandoor Oven" },
  { id: "griddle-cooking", order: 41, category: "Basic", typicalEquipment: "Griddle" },
];

// Get all device IDs in order
export const DEVICES = DEVICE_DATA.sort((a, b) => a.order - b.order).map((d) => d.id);

// Get premium device IDs
export const PREMIUM_DEVICES = DEVICE_DATA.filter((d) => d.category === "Premium").map((d) => d.id);

interface EquipmentAccordionProps {
  selectedDevices: string[];
  onDevicesChange: (devices: string[]) => void;
}

export function EquipmentAccordion({ selectedDevices, onDevicesChange }: EquipmentAccordionProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  const toggleDevice = (deviceId: string) => {
    const newDevices = selectedDevices.includes(deviceId)
      ? selectedDevices.filter((d) => d !== deviceId)
      : [...selectedDevices, deviceId];
    onDevicesChange(newDevices);
  };

  const clearDevices = () => {
    onDevicesChange([]);
  };

  const getDeviceLabel = (deviceId: string): string => {
    const key = deviceId as keyof typeof t.equipment;
    return t.equipment?.[key] || deviceId;
  };

  const activeCount = selectedDevices.length;

  return (
    <div>
      {/* Header - matching Preferences style with dropdown icon */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 text-charcoal cursor-pointer w-full text-left"
      >
        <ChefHat className="w-4 h-4 text-gold" />
        <span className="text-sm font-medium">{t.form?.method || "Available Method"}</span>
        <span className="text-stone text-xs">
          {t.form?.equipmentOptional || "(optional)"}
          {activeCount > 0 && ` • ${activeCount} ${t.preferences?.selected || "selected"}`}
        </span>
        <ChevronDown
          className={cn(
            "w-4 h-4 text-stone ml-auto transition-transform duration-200",
            expanded && "rotate-180"
          )}
        />
      </button>

      {/* Expanded Content */}
      {expanded && (
        <div className="pt-3 pl-6 animate-fade-up">
          <div className="flex items-center justify-between h-6 mb-2">
            <span className="text-xs text-stone uppercase tracking-wider">
              {(t.form as Record<string, string> | undefined)?.selectCookingMethods ||
                "SELECT COOKING METHODS"}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearDevices}
              className={cn(
                "text-xs text-stone hover:text-charcoal h-6 py-0 px-2 transition-opacity",
                activeCount > 0 ? "opacity-100" : "opacity-0 pointer-events-none"
              )}
            >
              {t.preferences?.clear || "Clear"}
            </Button>
          </div>
          <TooltipProvider delayDuration={200}>
            <div className="flex flex-wrap gap-2">
              {DEVICE_DATA.sort((a, b) => a.order - b.order).map((device) => {
                const isPremium = device.category === "Premium";
                const isSelected = selectedDevices.includes(device.id);
                const introKey = `${device.id}Intro` as keyof typeof t.equipment;
                const equipKey = `${device.id}Equip` as keyof typeof t.equipment;
                const introduction = t.equipment?.[introKey] || device.id;
                const equipment = t.equipment?.[equipKey] || device.typicalEquipment;

                return (
                  <Tooltip key={device.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => toggleDevice(device.id)}
                        className={cn(
                          "px-3 py-1.5 text-sm rounded-full border transition-all flex items-center gap-1.5",
                          isSelected
                            ? "bg-charcoal text-ivory border-charcoal"
                            : "bg-ivory text-charcoal border-stone/30 hover:border-gold"
                        )}
                        aria-pressed={isSelected}
                      >
                        {isPremium && <Crown className="w-3 h-3 text-gold" />}
                        {getDeviceLabel(device.id)}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      className="max-w-xs p-3 bg-charcoal text-ivory border-charcoal"
                    >
                      <div className="space-y-2">
                        <p className="text-sm">{introduction}</p>
                        <p className="text-xs text-stone-light">
                          <span className="font-medium">{t.equipment?.typicalEquipment}:</span>{" "}
                          {equipment}
                        </p>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </TooltipProvider>
        </div>
      )}
    </div>
  );
}
