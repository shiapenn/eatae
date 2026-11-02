import { useState } from "react";
import { BookOpen } from "lucide-react";
import { MENU_VIEW } from "@/components/layout/pageLayouts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GeneratedMenu, MenuInput } from "@/types/menu";
import { useLanguage } from "@/i18n/LanguageContext";

type Dish = GeneratedMenu["dishes"][number];

interface MenuDishListProps {
  dishes: Dish[];
  language: MenuInput["language"];
  symbol: string;
  fontClass: string;
  onViewRecipe: (dish: Dish) => void;
  showRecipes?: boolean;
}

export function MenuDishList({
  dishes,
  language,
  symbol,
  fontClass,
  onViewRecipe,
  showRecipes = true,
}: MenuDishListProps) {
  const { t } = useLanguage();
  const [hoveredDish, setHoveredDish] = useState<number | null>(null);

  return (
    <div className={MENU_VIEW.dishList}>
      {dishes.map((dish, index) => (
        <article
          key={index}
          className="group relative"
          onMouseEnter={() => setHoveredDish(index)}
          onMouseLeave={() => setHoveredDish(null)}
        >
          <div
            className={cn(
              "absolute -left-4 md:-left-12 top-0 text-5xl sm:text-6xl text-caption hidden sm:block",
              fontClass
            )}
          >
            {String(index + 1).padStart(2, "0")}
          </div>

          <div className={MENU_VIEW.dishBody}>
            <span className={cn("text-caption text-sm mb-1 block sm:hidden", fontClass)}>
              {String(index + 1).padStart(2, "0")}
            </span>

            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between mb-2 sm:mb-3 gap-1 sm:gap-4">
              <div className="flex-1 min-w-0">
                <h2
                  className={cn(
                    "text-xl sm:text-2xl md:text-3xl text-charcoal group-hover:text-gold transition-colors",
                    fontClass,
                    language === "cn" && "sm:whitespace-nowrap sm:overflow-hidden sm:text-ellipsis"
                  )}
                >
                  {language === "cn" && dish.nameCn ? dish.nameCn : dish.name}
                </h2>
              </div>
              <span className={cn("text-lg sm:text-xl text-gold flex-shrink-0", fontClass)}>
                {symbol}
                {dish.cost}
              </span>
            </div>

            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed mb-3 sm:mb-4">
              {dish.intro}
            </p>

            {showRecipes && (
              <Button
                variant="hero"
                size="sm"
                onClick={() => onViewRecipe(dish)}
                className="mb-3 sm:mb-4 w-full sm:w-auto gap-2"
              >
                <BookOpen className="w-4 h-4" />
                {t.menuOutput.viewRecipe}
              </Button>
            )}

            <div
              className={cn(
                "overflow-hidden transition-[max-height,opacity] duration-base motion-reduce:transition-none",
                hoveredDish === index ? "max-h-40 opacity-100" : "max-h-0 opacity-0"
              )}
            >
              <div className="flex flex-col gap-2 text-xs text-stone border-t border-stone/10 pt-4 mt-4">
                {dish.harvestCoords && (
                  <span className="flex items-start gap-2">
                    <span className="text-gold flex-shrink-0">{"\u25C9"}</span>
                    <span>{dish.harvestCoords}</span>
                  </span>
                )}
                {dish.harvestTime && (
                  <span className="flex items-start gap-2">
                    <span className="text-gold flex-shrink-0">{"\u25C9"}</span>
                    <span>{dish.harvestTime}</span>
                  </span>
                )}
                {dish.flavorMolecule && (
                  <span className="flex items-start gap-2">
                    <span className="text-gold flex-shrink-0">{"\u25C9"}</span>
                    <span>{dish.flavorMolecule}</span>
                  </span>
                )}
                {dish.unitCost && (
                  <span className="flex items-start gap-2">
                    <span className="text-gold flex-shrink-0">{"\u25C9"}</span>
                    <span>{dish.unitCost}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
