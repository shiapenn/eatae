import { useState } from "react";
import { ChefHat, ChevronDown, Crown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// Device data with order, category, introduction, and typical equipment
export interface DeviceInfo {
  id: string;
  order: number;
  category: "Basic" | "Premium";
  introduction: string;
  introductionCn: string;
  typicalEquipment: string;
  typicalEquipmentCn: string;
}

export const DEVICE_DATA: DeviceInfo[] = [
  { id: "stir-frying", order: 1, category: "Basic", introduction: "Quickly cooking small pieces in a wok with minimal oil over high heat.", introductionCn: "用少量油在锅中高温快速翻炒小块食材。", typicalEquipment: "Wok, Stir-fry Pan", typicalEquipmentCn: "炒锅, 炒锅" },
  { id: "boiling", order: 2, category: "Basic", introduction: "Cooking in vigorously bubbling liquid (e.g., noodles, eggs, dumplings).", introductionCn: "在沸腾的液体中烹饪（如面条、鸡蛋、饺子）。", typicalEquipment: "Pot, Saucepan", typicalEquipmentCn: "锅, 炖锅" },
  { id: "steaming", order: 3, category: "Basic", introduction: "Cooking with steam; preserves nutrients and texture (e.g., buns, fish, veggies).", introductionCn: "用蒸汽烹饪；保留营养和口感（如包子、鱼、蔬菜）。", typicalEquipment: "Steamer, Bamboo Steamer", typicalEquipmentCn: "蒸锅, 竹蒸笼" },
  { id: "pan-frying", order: 4, category: "Basic", introduction: "Cooking in shallow oil over medium-high heat (e.g., eggs, tofu, chicken).", introductionCn: "用浅油在中高火上烹饪（如鸡蛋、豆腐、鸡肉）。", typicalEquipment: "Frying Pan, Skillet", typicalEquipmentCn: "煎锅, 平底锅" },
  { id: "simmering", order: 5, category: "Basic", introduction: "Gently cooking in liquid just below boiling (e.g., soups, sauces, stews).", introductionCn: "在接近沸腾的液体中轻柔烹饪（如汤、酱、炖菜）。", typicalEquipment: "Pot, Saucepan", typicalEquipmentCn: "锅, 炖锅" },
  { id: "roasting", order: 6, category: "Basic", introduction: "Oven dry-heat cooking for meats or vegetables; common on weekends.", introductionCn: "烤箱干热烹饪肉类或蔬菜；周末常用。", typicalEquipment: "Roasting Pan, Oven", typicalEquipmentCn: "烤盘, 烤箱" },
  { id: "baking", order: 7, category: "Basic", introduction: "Dry oven heat for breads, cakes, casseroles.", introductionCn: "烤箱干热烹饪面包、蛋糕、砂锅菜。", typicalEquipment: "Oven, Baking Tray", typicalEquipmentCn: "烤箱, 烤盘" },
  { id: "deep-frying", order: 8, category: "Basic", introduction: "Fully submerging in hot oil (e.g., spring rolls, fried chicken).", introductionCn: "完全浸入热油中（如春卷、炸鸡）。", typicalEquipment: "Deep Fryer, Heavy Pot", typicalEquipmentCn: "油炸锅, 重锅" },
  { id: "sauteing", order: 9, category: "Basic", introduction: "Quick frying with tossing; similar to pan-frying but more active.", introductionCn: "快速翻炒；类似于煎但动作更多。", typicalEquipment: "Skillet, Frying Pan", typicalEquipmentCn: "平底锅, 煎锅" },
  { id: "shallow-fry", order: 10, category: "Basic", introduction: "Same as pan-frying; kept for clarity if used in your system.", introductionCn: "与煎相同；保留以明确区分。", typicalEquipment: "Frying Pan, Skillet", typicalEquipmentCn: "煎锅, 平底锅" },
  { id: "grilling", order: 11, category: "Basic", introduction: "Direct dry-heat cooking (indoor grill pan or outdoor BBQ).", introductionCn: "直接干热烹饪（室内烤盘或户外烧烤）。", typicalEquipment: "Grill, Skewers", typicalEquipmentCn: "烤架, 烤串" },
  { id: "gratin", order: 12, category: "Basic", introduction: "Topping with cheese/breadcrumbs and baking until golden.", introductionCn: "表面撒奶酪/面包屑烤至金黄。", typicalEquipment: "Baking Dish, Oven", typicalEquipmentCn: "烤盘, 烤箱" },
  { id: "braising", order: 13, category: "Basic", introduction: "Searing then slow-cooking in liquid (e.g., red-braised pork).", introductionCn: "先煎后在液体中慢炖（如红烧肉）。", typicalEquipment: "Dutch Oven, Braising Pan", typicalEquipmentCn: "铸铁锅, 焖锅" },
  { id: "pressure-cooking", order: 14, category: "Basic", introduction: "Fast stewing using steam pressure (e.g., beans, ribs, congee).", introductionCn: "利用蒸汽压力快速炖煮（如豆子、排骨、粥）。", typicalEquipment: "Pressure Cooker, Instant Pot", typicalEquipmentCn: "高压锅, 电压力锅" },
  { id: "slow-cooking", order: 15, category: "Basic", introduction: "Low-temp, long-duration (e.g., bone broth, pulled pork).", introductionCn: "低温长时间烹饪（如骨汤、手撕猪肉）。", typicalEquipment: "Slow Cooker, Crockpot", typicalEquipmentCn: "慢炖锅, 砂锅" },
  { id: "poaching", order: 16, category: "Basic", introduction: "Gentle cooking in simmering liquid (e.g., eggs, fish).", introductionCn: "在微沸液体中轻柔烹饪（如鸡蛋、鱼）。", typicalEquipment: "Poaching Pan, Shallow Pan", typicalEquipmentCn: "煮蛋锅, 浅锅" },
  { id: "blanching", order: 17, category: "Basic", introduction: "Brief boil + ice bath (e.g., green beans, broccoli).", introductionCn: "短暂水煮后冰浴（如四季豆、西兰花）。", typicalEquipment: "Pot, Ice Bath", typicalEquipmentCn: "锅, 冰水" },
  { id: "microwaving", order: 18, category: "Basic", introduction: "Reheating or quick cooking (e.g., defrosting, steaming veggies).", introductionCn: "加热或快速烹饪（如解冻、蒸蔬菜）。", typicalEquipment: "Microwave Oven", typicalEquipmentCn: "微波炉" },
  { id: "convection-cooking", order: 19, category: "Basic", introduction: "Fan-assisted oven baking; faster and more even.", introductionCn: "风扇辅助烤箱烘烤；更快更均匀。", typicalEquipment: "Convection Oven", typicalEquipmentCn: "对流烤箱" },
  { id: "induction-cooking", order: 20, category: "Basic", introduction: "Electromagnetic stovetop heating; common in modern Chinese kitchens.", introductionCn: "电磁炉加热；现代中式厨房常见。", typicalEquipment: "Induction Cooktop, Magnetic Pans", typicalEquipmentCn: "电磁炉, 磁性锅具" },
  { id: "en-papillote", order: 21, category: "Basic", introduction: "Baking in parchment pouch (e.g., fish with herbs).", introductionCn: "在羊皮纸袋中烘烤（如香草鱼）。", typicalEquipment: "Parchment Paper, Baking Sheet", typicalEquipmentCn: "烘焙纸, 烤盘" },
  { id: "broiling", order: 22, category: "Basic", introduction: "Top-down radiant heat (e.g., melting cheese, browning tops).", introductionCn: "从上方辐射热量（如融化奶酪、表面焦化）。", typicalEquipment: "Broiler, Oven", typicalEquipmentCn: "烤架, 烤箱" },
  { id: "rice-sushi-prep", order: 23, category: "Premium", introduction: "Making vinegared rice + assembly; niche unless sushi enthusiast.", introductionCn: "制作醋饭和组装；除非是寿司爱好者否则较少用。", typicalEquipment: "Rice Cooker, Bamboo Mat", typicalEquipmentCn: "电饭煲, 竹帘" },
  { id: "tempura", order: 24, category: "Premium", introduction: "Japanese-style battered deep-frying.", introductionCn: "日式面糊油炸。", typicalEquipment: "Deep Fryer, Thermometer", typicalEquipmentCn: "油炸锅, 温度计" },
  { id: "tostada", order: 25, category: "Basic", introduction: "Crisping tortillas + topping; occasional Mexican-inspired meal.", introductionCn: "酥脆玉米饼配料；偶尔的墨西哥风味餐。", typicalEquipment: "Frying Pan, Baking Sheet", typicalEquipmentCn: "煎锅, 烤盘" },
  { id: "coconut-milk-stew", order: 26, category: "Basic", introduction: "SE Asian-style stewing; flavorful but not daily.", introductionCn: "东南亚风格炖煮；风味独特但非日常。", typicalEquipment: "Pot, Stew Pot", typicalEquipmentCn: "锅, 炖锅" },
  { id: "wok-cooking", order: 27, category: "Basic", introduction: "General term; overlaps with stir-frying & deep-frying.", introductionCn: "通用术语；与炒和油炸重叠。", typicalEquipment: "Wok", typicalEquipmentCn: "炒锅" },
  { id: "char-grill", order: 28, category: "Basic", introduction: "Grilling over charcoal for smoky flavor.", introductionCn: "用木炭烤制获得烟熏风味。", typicalEquipment: "Charcoal Grill, Grate", typicalEquipmentCn: "炭火烤架, 烤网" },
  { id: "asado", order: 29, category: "Premium", introduction: "South American open-fire meat roasting.", introductionCn: "南美明火烤肉。", typicalEquipment: "Grill, Asado Pit", typicalEquipmentCn: "烤架, 烤坑" },
  { id: "claypot-cooking", order: 30, category: "Premium", introduction: "Slow clay-pot braising (e.g., claypot rice).", introductionCn: "砂锅慢炖（如煲仔饭）。", typicalEquipment: "Clay Pot", typicalEquipmentCn: "砂锅" },
  { id: "fermentation", order: 31, category: "Premium", introduction: "Making kimchi, yogurt, pickles—requires time/skill.", introductionCn: "制作泡菜、酸奶、腌菜——需要时间和技巧。", typicalEquipment: "Fermentation Jar", typicalEquipmentCn: "发酵罐" },
  { id: "canning-pickling", order: 32, category: "Premium", introduction: "Home preservation; seasonal or hobbyist.", introductionCn: "家庭保存；季节性或爱好者。", typicalEquipment: "Canning Jars, Pressure Canner", typicalEquipmentCn: "密封罐, 压力锅" },
  { id: "cold-brew", order: 33, category: "Basic", introduction: "Coffee/tea steeped cold for 12+ hrs.", introductionCn: "咖啡/茶冷泡12小时以上。", typicalEquipment: "Cold Brew Maker, Jar", typicalEquipmentCn: "冷泡壶, 玻璃罐" },
  { id: "smoking-hot", order: 34, category: "Premium", introduction: "Hot-smoking meats/fish; requires smoker.", introductionCn: "热熏肉类/鱼类；需要熏炉。", typicalEquipment: "Smoker", typicalEquipmentCn: "熏炉" },
  { id: "smoking-cold", order: 35, category: "Premium", introduction: "Cold-smoking for flavor (e.g., salmon); advanced.", introductionCn: "冷熏增添风味（如三文鱼）；高级技术。", typicalEquipment: "Cold Smoke Generator", typicalEquipmentCn: "冷烟发生器" },
  { id: "sous-vide", order: 36, category: "Premium", introduction: "Precision water-bath cooking; popular among enthusiasts.", introductionCn: "精准水浴烹饪；爱好者中流行。", typicalEquipment: "Immersion Circulator", typicalEquipmentCn: "浸入式循环器" },
  { id: "flambe", order: 37, category: "Premium", introduction: "Igniting alcohol for drama/flavor; rare at home.", introductionCn: "点燃酒精增添效果和风味；家庭少用。", typicalEquipment: "Flame-safe Pan, Lighter", typicalEquipmentCn: "耐火锅, 打火机" },
  { id: "rotisserie-cooking", order: 38, category: "Premium", introduction: "Spinning spit-roast; uncommon without equipment.", introductionCn: "旋转烤肉；无设备不常见。", typicalEquipment: "Rotisserie Grill", typicalEquipmentCn: "旋转烤架" },
  { id: "shawarma", order: 39, category: "Premium", introduction: "Vertical rotisserie; rarely replicated at home.", introductionCn: "垂直旋转烤肉；家庭很难复制。", typicalEquipment: "Vertical Spit", typicalEquipmentCn: "垂直烤架" },
  { id: "tandoori", order: 40, category: "Premium", introduction: "Clay oven cooking; specialty method.", introductionCn: "泥炉烹饪；特殊方法。", typicalEquipment: "Tandoor Oven", typicalEquipmentCn: "坦都炉" },
  { id: "griddle-cooking", order: 41, category: "Basic", introduction: "Flat-top cooking (e.g., pancakes, quesadillas).", introductionCn: "平顶烹饪（如煎饼、墨西哥饼）。", typicalEquipment: "Griddle", typicalEquipmentCn: "平底锅" },
];

// Get all device IDs in order
export const DEVICES = DEVICE_DATA.sort((a, b) => a.order - b.order).map(d => d.id);

// Get premium device IDs
export const PREMIUM_DEVICES = DEVICE_DATA.filter(d => d.category === "Premium").map(d => d.id);

interface EquipmentAccordionProps {
  selectedDevices: string[];
  onDevicesChange: (devices: string[]) => void;
}

export function EquipmentAccordion({ selectedDevices, onDevicesChange }: EquipmentAccordionProps) {
  const { t, language } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  const toggleDevice = (deviceId: string) => {
    const newDevices = selectedDevices.includes(deviceId)
      ? selectedDevices.filter(d => d !== deviceId)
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
    <div className="space-y-3">
      {/* Header - matching Preferences style with dropdown icon */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 text-charcoal cursor-pointer w-full text-left"
      >
        <ChefHat className="w-4 h-4 text-gold" />
        <span className="text-sm font-medium">{t.form?.equipment || "Available Equipment"}</span>
        <span className="text-stone text-xs">
          {t.form?.equipmentOptional || "(optional)"}
          {activeCount > 0 && ` • ${activeCount} ${t.preferences?.selected || "selected"}`}
        </span>
        <ChevronDown
          className={cn("w-4 h-4 text-stone ml-auto transition-transform duration-200", expanded && "rotate-180")}
        />
      </button>

      {/* Expanded Content */}
      {expanded && (
        <div className="space-y-3 pl-6 animate-fade-up">
          <div className="flex items-center justify-between h-6">
            <span className="text-xs text-stone uppercase tracking-wider">
              {t.equipment?.selectMethods}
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
                const introduction = language === "zh" ? device.introductionCn : device.introduction;
                const equipment = language === "zh" ? device.typicalEquipmentCn : device.typicalEquipment;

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
                    <TooltipContent side="top" className="max-w-xs p-3 bg-charcoal text-ivory border-charcoal">
                      <div className="space-y-2">
                        <p className="text-sm">{introduction}</p>
                        <p className="text-xs text-stone-light">
                          <span className="font-medium">{t.equipment?.typicalEquipment}:</span> {equipment}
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
