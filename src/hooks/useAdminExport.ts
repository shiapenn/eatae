// useAdminExport — orchestration hook for the admin export dialog.
//
// ## Modification Guide
// - Adjust template wiring in `buildFullMenuHtml`.
// - PDF/JPG capture lives in `src/lib/pdf/pdfExporter.ts`.
import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { GeneratedMenu, MenuInput } from "@/types/menu";
import { sanitizeField as s } from "@/lib/sanitize";
import { getDynamicSizing } from "@/lib/pdf/renderSpec";
import {
  exportToPdf,
  exportToJpg,
  createOffscreenContainer,
  fitToA4,
  exportDishesPdf,
} from "@/lib/pdf/pdfExporter";
import { generateSafeFilename } from "@/lib/pdf/pdfUtils";
import { buildMenuHtml, type MenuTemplateData } from "@/lib/pdf/menuTemplate";
import { buildDishHtml, type DishTemplateDish } from "@/lib/pdf/dishTemplate";
import type { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";

export type ExportScope = "dishes" | "menu";
export type ExportFormat = "pdf" | "json" | "jpg";

type Translation = ReturnType<typeof useLanguage>["t"];

interface UseAdminExportOptions {
  menuData: GeneratedMenu;
  inputData: MenuInput;
  menuId: string;
  t: Translation;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  currentTemplate: any;
  onComplete: () => void;
}

function sanitizeMenuForTemplate(menu: GeneratedMenu): MenuTemplateData {
  return {
    carteBlanche: {
      phrase: s(menu.carteBlanche.phrase),
      phraseCn: menu.carteBlanche.phraseCn ? s(menu.carteBlanche.phraseCn) : undefined,
      symbol: s(menu.carteBlanche.symbol),
    },
    manifesto: menu.manifesto.map((line) => s(line)),
    dishes: menu.dishes.map((d) => ({
      name: s(d.name),
      nameCn: d.nameCn ? s(d.nameCn) : undefined,
      cost: d.cost,
      intro: s(d.intro),
    })),
    totalCost: menu.totalCost,
  };
}

/** Sanitize an optional string field, preserving `undefined`. */
function sOpt(value: string | null | undefined): string | undefined {
  return value === null || value === undefined || value === "" ? undefined : s(value);
}

/**
 * Sanitize the recipe sub-object. Every field below is interpolated into raw
 * HTML by `buildDishHtml`, so all of it — not just the dish name/intro — must
 * be stripped of markup first.
 */
function sanitizeRecipeForTemplate(
  recipe: GeneratedMenu["dishes"][number]["recipe"]
): DishTemplateDish["recipe"] {
  if (!recipe) return undefined;

  const ingredients = Array.isArray(recipe.ingredients)
    ? recipe.ingredients.map((item) => s(String(item)))
    : recipe.ingredients && typeof recipe.ingredients === "object"
      ? Object.fromEntries(
          Object.entries(recipe.ingredients).map(([name, qty]) => [
            s(String(name)),
            s(String(qty ?? "")),
          ])
        )
      : undefined;

  return {
    ingredients,
    steps: Array.isArray(recipe.steps) ? recipe.steps.map((step) => s(String(step))) : undefined,
    tips: sOpt(recipe.tips),
    cookingTime: sOpt(recipe.cookingTime),
    servings:
      recipe.servings === null || recipe.servings === undefined
        ? undefined
        : s(String(recipe.servings)),
  };
}

function sanitizeDishForTemplate(dish: GeneratedMenu["dishes"][number]): DishTemplateDish {
  return {
    name: s(dish.name),
    nameCn: dish.nameCn ? s(dish.nameCn) : undefined,
    intro: s(dish.intro),
    cost: dish.cost,
    harvestCoords: sOpt(dish.harvestCoords),
    harvestTime: sOpt(dish.harvestTime),
    flavorMolecule: sOpt(dish.flavorMolecule),
    recipe: sanitizeRecipeForTemplate(dish.recipe),
  };
}

export function useAdminExport({
  menuData,
  inputData,
  menuId,
  t,
  currentTemplate,
  onComplete,
}: UseAdminExportOptions) {
  const [isExporting, setIsExporting] = useState(false);

  const cleanupTempContainer = useCallback((container: HTMLElement | null) => {
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }, []);

  const buildFullMenuHtml = useCallback((): string => {
    if (!currentTemplate) throw new Error("No template selected");
    const sizing = getDynamicSizing(menuData.dishes.length, true);
    const sanitizedMenu = sanitizeMenuForTemplate(menuData);
    const currencySymbol = inputData.currency || "$";
    return buildMenuHtml({
      menu: sanitizedMenu,
      input: {
        location: s(inputData.location),
        date: inputData.date,
        currency: currencySymbol,
        persons: inputData.persons,
        language: inputData.language,
      },
      template: currentTemplate,
      sizing,
      i18n: {
        carteBlancheLabel: t.exportPdf?.carteBlanche || "Carte Blanche",
        totalPerPerson: t.exportPdf?.totalPerPerson || t.menuOutput.totalPerPerson,
        footerGenerated: t.exportPdf?.generatedBy || t.menuOutput.footerGenerated,
      },
    });
  }, [currentTemplate, menuData, inputData, t]);

  const exportAsJson = useCallback(
    (scope: ExportScope) => {
      const exportData = {
        menuId,
        exportedAt: new Date().toISOString(),
        scope,
        input: inputData,
        menu: menuData,
      };
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `eatae-${scope}-${menuId.slice(0, 8)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    },
    [menuId, inputData, menuData]
  );

  const exportAsJpg = useCallback(
    async (scope: ExportScope) => {
      let tempContainer: HTMLDivElement | null = null;
      try {
        tempContainer = createOffscreenContainer();
        tempContainer.innerHTML = buildFullMenuHtml();
        const root = tempContainer.firstElementChild as HTMLElement;
        fitToA4(root);
        const jpgFilename = `eatae-${scope}-${menuId.slice(0, 8)}.jpg`;
        await exportToJpg(root, jpgFilename, { scale: 3 });
      } finally {
        cleanupTempContainer(tempContainer);
      }
    },
    [buildFullMenuHtml, cleanupTempContainer, menuId]
  );

  const exportMenuPdf = useCallback(async () => {
    if (!currentTemplate) return;
    let tempContainer: HTMLDivElement | null = null;
    try {
      tempContainer = createOffscreenContainer();
      tempContainer.innerHTML = buildFullMenuHtml();
      const root = tempContainer.firstElementChild as HTMLElement;
      fitToA4(root);

      await document.fonts.ready;
      await new Promise((resolve) => setTimeout(resolve, 100));

      const filename = generateSafeFilename(inputData.location, inputData.date, inputData.language);
      await exportToPdf(root, filename);
    } finally {
      cleanupTempContainer(tempContainer);
    }
  }, [currentTemplate, buildFullMenuHtml, cleanupTempContainer, inputData]);

  const handleExport = useCallback(
    async (scope: ExportScope, format: ExportFormat) => {
      setIsExporting(true);
      try {
        if (format === "pdf" && menuId) {
          try {
            const exportType = scope === "menu" ? "menu_card" : "dish_pack";
            const { data, error } = await supabase.functions.invoke("export-menu", {
              body: {
                menuId,
                type: exportType,
                format: "pdf",
                language: inputData.language === "cn" ? "zh" : "en",
              },
            });
            if (!error && data?.allowed && data?.downloadUrl) {
              const filename = generateSafeFilename(
                inputData.location,
                inputData.date,
                inputData.language
              );
              const link = document.createElement("a");
              link.href = data.downloadUrl;
              link.download = filename;
              document.body.appendChild(link);
              link.click();
              link.remove();
              toast.success("Export completed!");
              onComplete();
              setIsExporting(false);
              return;
            }
          } catch (serverErr) {
            console.warn("Unified server export fallback to client render:", serverErr);
          }
        }

        if (format === "json") {
          exportAsJson(scope);
        } else if (format === "jpg") {
          await exportAsJpg(scope);
        } else if (scope === "menu") {
          await exportMenuPdf();
        } else {
          await exportDishesPdf(
            menuData.dishes,
            menuId,
            inputData.language,
            (dish, dishIndex, totalDishes) =>
              buildDishHtml({
                dish: sanitizeDishForTemplate(dish),
                dishIndex,
                totalDishes,
                language: inputData.language,
              })
          );
        }
        toast.success("Export completed!");
        onComplete();
      } catch (error) {
        console.error("Export failed:", error);
        toast.error("Export failed. Please try again.");
      } finally {
        setIsExporting(false);
      }
    },
    [exportAsJson, exportAsJpg, exportMenuPdf, menuData, menuId, inputData, onComplete]
  );

  return { isExporting, handleExport };
}
