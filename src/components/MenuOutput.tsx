// MenuOutput
// Top-level menu render — composes header, dishes, totals, action bar, and the
// modals stack. State and orchestration live in `useMenuOutputActions`.
//
// ## Modification Guide
// - Action handlers + visibility flags: `src/hooks/useMenuOutputActions.ts`.
// - Dish list: `src/components/menu-output/MenuDishList.tsx`.
// - Action bar: `src/components/menu-output/MenuActionsBar.tsx`.
// - All overlay modals: `src/components/menu-output/MenuModalsStack.tsx`.
import { Info, BadgeCheck, Globe, Lock } from "lucide-react";
import { MENU_VIEW } from "@/components/layout/pageLayouts";
import { formatDate } from "@/lib/localeFormat";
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
  isShared?: boolean;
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
  isShared,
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
    <section className={MENU_VIEW.section}>
      <div className={MENU_VIEW.container}>
        <header className={MENU_VIEW.header}>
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

        <div className={MENU_VIEW.meta}>
          <span>{input.location}</span>
          <span>{formatDate(input.date, language)}</span>
          {isOwner && typeof isShared === "boolean" && (
            <span
              data-testid="menu-view-sharing-badge"
              data-sharing-state={isShared ? "shared" : "private"}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground bg-muted border border-border px-2.5 py-0.5 rounded-full select-none"
            >
              {isShared ? (
                <Globe className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
              )}
              {isShared ? t.shareMenu.statusShared : t.shareMenu.statusPrivate}
            </span>
          )}
          {purchased && (
            <span
              data-testid="menu-purchased-badge"
              className="inline-flex items-center gap-1 text-xs font-medium text-gold bg-gold/10 border border-gold/20 px-2.5 py-0.5 rounded-full select-none"
            >
              <BadgeCheck className="w-3.5 h-3.5 text-gold" aria-hidden="true" />
              {t.menuOutput.purchased}
            </span>
          )}
        </div>
        <div className={MENU_VIEW.manifestoWrap}>
          <div className={MENU_VIEW.manifesto}>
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

        <div className="border-t border-stone/20 pt-8 sm:pt-12">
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
            {formatDate(input.date, language)}
          </p>
        </footer>
      </div>

      <MenuModalsStack menu={menu} input={input} symbol={symbol} user={user} actions={actions} />
    </section>
  );
}
