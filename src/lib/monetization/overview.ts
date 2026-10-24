/**
 * ## Modification Guide
 * Design: admin locale owns labels. Logic: this is the planned, not activated,
 * state/surface map; the Phase 2 resolver will own runtime permissions.
 * Data: setting and trigger keys, never duplicate prices or quotas here.
 */
export const OVERVIEW_STATES = [
  "guest",
  "free",
  "menu_pass",
  "home_chef",
  "pro_host",
  "shared_viewer",
] as const;
export const OVERVIEW_SURFACES = [
  "refine",
  "generate",
  "menu",
  "share",
  "export",
  "pricing",
  "billing",
] as const;
export const TRIGGER_REGISTRY = {
  refine: ["premium_equipment", "complex_preferences"],
  generate: ["menu_generation_limit"],
  menu: ["recipe_access"],
  share: [],
  export: ["pdf_export", "pdf_limit"],
  pricing: [],
  billing: [],
} as const;
type State = (typeof OVERVIEW_STATES)[number];
type Surface = (typeof OVERVIEW_SURFACES)[number];
export function overviewCell(state: State, surface: Surface, subscriptionsEnabled: boolean) {
  const tier =
    subscriptionsEnabled && (state === "home_chef" || state === "pro_host") ? state : "free";
  const owner = state !== "guest" && state !== "shared_viewer";
  const unlocked = owner && (state === "menu_pass" || tier !== "free");
  const keys: string[] = [];
  let action = "available";
  switch (surface) {
    case "refine":
      action = state === "guest" ? "formOnly" : tier === "free" ? "restricted" : "available";
      keys.push(
        "catalog.policy_ref",
        "options.free_max_preferences",
        "offers.subscription.enabled"
      );
      break;
    case "generate":
      action = state === "guest" ? "loginRequired" : "weeklyLimit";
      keys.push(`limits.${tier}.weekly_menus`);
      break;
    case "menu":
      action = !owner ? "overviewOnly" : unlocked ? "fullRecipe" : "teaser";
      keys.push("teaser.ingredient_count", "teaser.step_count", "offers.subscription.enabled");
      break;
    case "share":
      action =
        state === "guest" ? "loginRequired" : state === "shared_viewer" ? "clone" : "shareLink";
      keys.push("share.clone_daily_cap", "share.clone_rate_limit");
      break;
    case "export":
      action = !owner || !unlocked ? "blocked" : state === "menu_pass" ? "noQuota" : "weeklyLimit";
      keys.push(
        "exports.menu_pdf.enabled",
        "exports.menu_pdf.audience",
        ...(state === "menu_pass" ? [] : [`limits.${tier}.weekly_pdfs`])
      );
      break;
    case "pricing":
      action = "offers";
      keys.push(
        "offers.menu_pass.enabled",
        "offers.menu_pass.price_cents",
        "offers.subscription.enabled"
      );
      break;
    case "billing":
      action = state === "guest" ? "loginRequired" : "usage";
      keys.push(`limits.${tier}.weekly_menus`, `limits.${tier}.weekly_pdfs`);
      break;
  }
  return { action, keys, triggers: TRIGGER_REGISTRY[surface] };
}
