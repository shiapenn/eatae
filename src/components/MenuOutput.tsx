// MenuOutput
// Top-level menu render — composes header, dishes, totals, action bar, and the
// modals stack. State and orchestration live in `useMenuOutputActions`.
//
// ## Modification Guide
// - Action handlers + visibility flags: `src/hooks/useMenuOutputActions.ts`.
// - Dish list: `src/components/menu-output/MenuDishList.tsx`.
// - Action bar: `src/components/menu-output/MenuActionsBar.tsx`.
// - All overlay modals: `src/components/menu-output/MenuModalsStack.tsx`.
import { Info, BadgeCheck } from "lucide-react";
import { GeneratedMenu, MenuInput, CURRENCIES } from "@/types/menu";
import { useMenuFeedback } from "@/components/MenuFeedback";
import { useMenuOutputActions } from "@/hooks/useMenuOutputActions";
import { MenuDishList } from "@/components/menu-output/MenuDishList";
import { MenuActionsBar } from "@/components/menu-output/MenuActionsBar";
import { MenuModalsStack } from "@/components/menu-output/MenuModalsStack";
import { cn } from "@/lib/utils";
import { User } from "@supabase/supabase-js";
import { useLanguage } from "@/i18n/LanguageContext";
interface MenuOutputProps {
  menu: GeneratedMenu;
  input: MenuInput;
  user: User | null;
  menuId?: string;
  isOwner?: boolean;
  purchased?: boolean;
  initialContent?: {
    mode: "none" | "teaser" | "full";
    dishes: Array<{ dish_index: number; recipe: unknown }>;
  };
}

export function MenuOutput({
  menu,
  input,
  user,
  menuId,
  isOwner = true,
  purchased = false,
  initialContent,
}: MenuOutputProps) {
  const { t, language } = useLanguage();
  const actions = useMenuOutputActions({ menu, user, menuId, isOwner, purchased, initialContent });

  const feedbackState = useMenuFeedback(menuId ?? "");
  const canCollectMenuFeedback = Boolean(user && menuId && isOwner);

  const currency = CURRENCIES.find((c) => c.code === input.currency);
  const symbol = currency?.symbol || "$";

  const isChinese = input.language === "cn";
  const fontClass = isChinese ? "font-serif-cn" : "font-serif";

  return (
    <section className="min-h-screen min-h-screen-dvh py-12 sm:py-20 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        <header className="text-center mb-10 sm:mb-16 opacity-0 animate-fade-up">
          <div className="inline-block mb-3 sm:mb-4">
            <span className="text-gold text-xs sm:text-sm tracking-eatae-tight sm:tracking-eatae-wide uppercase">
              {t.menuOutput.carteBlanche}
            </span>
          </div>
          <h1
            className={cn(
              "text-3xl sm:text-4xl md:text-5xl lg:text-6xl text-charcoal mb-2 sm:mb-3 px-2",
              fontClass
            )}
          >
            {input.language === "cn" ? menu.carteBlanche.phraseCn : menu.carteBlanche.phrase}
          </h1>
          <p className="text-gold text-base sm:text-lg">{menu.carteBlanche.symbol}</p>
        </header>

        <div className="text-center mb-6 flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
          <span>{input.location}</span>
          <span>
            {new Date(`${input.date}T12:00:00`).toLocaleDateString(
              language === "zh" ? "zh-CN" : "en-US"
            )}
          </span>
          {purchased && (
            <span
              data-testid="menu-purchased-badge"
              className="inline-flex items-center gap-1 text-xs font-medium text-gold bg-gold/10 border border-gold/20 px-2.5 py-0.5 rounded-full"
            >
              <BadgeCheck className="w-3.5 h-3.5 text-gold" />
              {t.menuOutput.purchased}
            </span>
          )}
        </div>
        <div className="text-center mb-12 sm:mb-20 opacity-0 animate-fade-up stagger-1">
          <div className="border-t border-b border-stone/20 py-8 sm:py-12 px-4 sm:px-8">
            {menu.manifesto.map((line, i) => (
              <p
                key={i}
                className={cn(
                  "text-base sm:text-lg md:text-xl text-charcoal/80 italic leading-relaxed mb-2 last:mb-0",
                  fontClass
                )}
              >
                {line}
              </p>
            ))}
          </div>
        </div>

        <MenuDishList
          dishes={menu.dishes}
          language={input.language}
          symbol={symbol}
          fontClass={fontClass}
          onViewRecipe={actions.handleViewRecipe}
          showRecipes={isOwner && Boolean(menuId && user)}
        />

        <div className="border-t border-stone/20 pt-8 sm:pt-12 opacity-0 animate-fade-up stagger-5">
          <div className="flex items-center justify-between mb-8 sm:mb-12">
            <span className="text-base sm:text-lg text-stone">{t.menuOutput.totalPerPerson}</span>
            <span className={cn("text-2xl sm:text-3xl text-charcoal", fontClass)}>
              {symbol}
              {(menu.totalCost / input.persons).toFixed(2)}
            </span>
          </div>

          {menu.chefsNotes && (
            <div className="bg-card rounded-lg p-5 sm:p-8 mb-8 sm:mb-12">
              <div className="flex items-center gap-2 mb-3 sm:mb-4">
                <Info className="w-4 h-4 text-gold" />
                <h3 className="text-xs sm:text-sm font-medium text-gold uppercase tracking-wider">
                  {t.menuOutput.chefsNotes}
                </h3>
              </div>
              <div className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                {menu.chefsNotes}
              </div>
            </div>
          )}
        </div>

        <MenuActionsBar
          menu={menu}
          input={input}
          menuId={menuId}
          isSaving={actions.isSaving}
          onSave={actions.handleSaveMenu}
          onExport={actions.handleExportPDF}
          feedbackState={feedbackState}
          canCollectMenuFeedback={canCollectMenuFeedback}
          isOwner={isOwner}
        />

        <footer className="text-center mt-12 sm:mt-20 pt-8 sm:pt-12 border-t border-stone/10">
          <p className="text-xs text-stone">
            {t.menuOutput.footerGenerated} {"\u2022"} {input.location} {"\u2022"}{" "}
            {new Date(input.date).toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
        </footer>
      </div>

      <MenuModalsStack menu={menu} input={input} symbol={symbol} user={user} actions={actions} />
    </section>
  );
}
