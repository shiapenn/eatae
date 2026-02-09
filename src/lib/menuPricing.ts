/**
 * Menu Pricing Normalization
 *
 * ## Modification Guide
 * - **Design Tweak**: N/A (this is pure data normalization)
 * - **Logic Swap**: Adjust the detection thresholds inside `shouldScalePerPersonToPartyTotal()`.
 * - **Data Source**: Works on `GeneratedMenu` + `MenuInput` returned by the backend generator or loaded from the database.
 *
 * Purpose:
 * The generator may sometimes return `dish.cost` and `menu.totalCost` as **per-person totals** instead of
 * **whole-party totals**. The UI contract for this app is:
 * - `dish.cost` is the cost for the entire party (all diners)
 * - `menu.totalCost` equals `sum(dish.cost)` and is also for the entire party
 * - "Total per person" is computed as `menu.totalCost / input.persons`
 *
 * This helper detects the per-person case and scales costs by `input.persons`.
 */

import type { GeneratedMenu, MenuInput } from "@/types/menu";

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function sumDishCosts(menu: GeneratedMenu): number {
  return (menu.dishes || []).reduce((acc, dish) => {
    const cost = dish?.cost;
    return acc + (typeof cost === "number" && Number.isFinite(cost) ? cost : 0);
  }, 0);
}

function relDist(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return Number.POSITIVE_INFINITY;
  return Math.abs(a - b) / b;
}

function shouldScalePerPersonToPartyTotal(args: {
  dishSum: number;
  diners: number;
  budgetPerPerson: number;
}): boolean {
  const { dishSum, diners, budgetPerPerson } = args;

  if (!Number.isFinite(dishSum) || dishSum <= 0) return false;
  if (!Number.isFinite(diners) || diners <= 1) return false;
  if (!Number.isFinite(budgetPerPerson) || budgetPerPerson <= 0) return false;

  const totalBudget = budgetPerPerson * diners;

  // If dishSum is much closer to the per-person budget than the total budget,
  // we treat costs as per-person totals and scale them by diners.
  const distToPerPerson = relDist(dishSum, budgetPerPerson);
  const distToTotal = relDist(dishSum, totalBudget);

  return distToPerPerson <= 0.35 && distToTotal > 0.35;
}

export function normalizeGeneratedMenuPricing(menu: GeneratedMenu, input: MenuInput): GeneratedMenu {
  const diners = Math.max(1, Number(input.persons) || 1);
  const budgetPerPerson = Number(input.budget) || 0;

  const dishSum = sumDishCosts(menu);

  // Always ensure totalCost matches the dish sum (after any scaling).
  const base: GeneratedMenu = {
    ...menu,
    dishes: menu.dishes?.map((d) => ({ ...d })) ?? [],
    totalCost: dishSum,
  };

  if (!shouldScalePerPersonToPartyTotal({ dishSum, diners, budgetPerPerson })) {
    return base;
  }

  const scaledDishes = base.dishes.map((dish) => {
    const cost = typeof dish.cost === "number" && Number.isFinite(dish.cost) ? roundMoney(dish.cost * diners) : dish.cost;
    return { ...dish, cost };
  });

  const scaledMenu: GeneratedMenu = {
    ...base,
    dishes: scaledDishes,
    totalCost: scaledDishes.reduce((acc, d) => acc + (typeof d.cost === "number" && Number.isFinite(d.cost) ? d.cost : 0), 0),
  };

  return scaledMenu;
}
