/** ## Modification Guide: guard for the removed "3× generation speed" plan claim.
 * The pricing, billing and upgrade copy must never promise faster generation: no tier routes
 * requests faster (see supabase/functions/generate-menu), so the claim cannot be reinstated from
 * copy alone. To change Pro Host bullets, edit TIER_CONFIGS (src/types/subscription.ts) and the
 * mirrored keys in src/i18n/locales/{en,zh}.json; the loader fills plan numbers from planCopy.
 * The dead `upgrade.*` locale section (an older duplicate of `upgradeTriggers.*`) was deleted on
 * 2026-11-04 because nothing rendered it; keep it deleted — see the last test. */
import { describe, expect, it } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";
import { TIER_CONFIGS } from "@/types/subscription";
import { TRIGGER_MESSAGES } from "@/config/upgradeTriggerMessages";

/** Copy surfaces the app actually renders: pricing cards, billing card, cancellation and upgrade prompts. */
const RENDERED_SECTIONS = ["pricing", "billing", "cancellation", "changePlan", "upgradeTriggers"];
const CLAIM = /3×|3 倍|generation speed|\bspeed\b|速度/;

function collectStrings(node: unknown, path: string, out: [string, string][]) {
  if (typeof node === "string") out.push([path, node]);
  else if (Array.isArray(node)) node.forEach((v, i) => collectStrings(v, `${path}[${i}]`, out));
  else if (node && typeof node === "object")
    for (const [k, v] of Object.entries(node)) collectStrings(v, path ? `${path}.${k}` : k, out);
  return out;
}

function lookup(root: unknown, key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (value, part) =>
        value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined,
      root
    );
}

describe("no unsupported generation-speed claim", () => {
  it("Pro Host card lists four bullets with no speed claim", () => {
    const proHost = TIER_CONFIGS.find((t) => t.id === "pro_host")!;
    expect(proHost.features).toHaveLength(4);
    expect(proHost.featuresKeys).toHaveLength(4);
    expect(proHost.features).not.toContain("3× generation speed");
    expect(proHost.featuresKeys).not.toContain("pricing.features.proHostSpeed");
    for (const bullet of [...proHost.features, ...proHost.featuresKeys])
      expect(bullet).not.toMatch(CLAIM);
  });

  it("every tier keeps features and featuresKeys aligned", () => {
    for (const tier of TIER_CONFIGS) expect(tier.features).toHaveLength(tier.featuresKeys.length);
  });

  it("no rendered English or Chinese copy repeats the claim", () => {
    for (const [locale, bundle] of [
      ["en", en],
      ["zh", zh],
    ] as const) {
      for (const section of RENDERED_SECTIONS) {
        for (const [path, text] of collectStrings(
          (bundle as Record<string, unknown>)[section],
          `${locale}.${section}`,
          []
        ))
          if (CLAIM.test(text)) throw new Error(`${path} still claims generation speed: ${text}`);
      }
    }
  });

  it("upgrade prompts list three value props that all resolve in both languages", () => {
    for (const [id, message] of Object.entries(TRIGGER_MESSAGES)) {
      expect(message.valueProps).toHaveLength(message.valuePropKeys.length);
      for (const prop of message.valueProps) expect(prop).not.toMatch(CLAIM);
      for (const key of message.valuePropKeys) {
        expect(typeof lookup(en, key), `${id} ${key} in en`).toBe("string");
        expect(typeof lookup(zh, key), `${id} ${key} in zh`).toBe("string");
      }
    }
  });

  it("the unrendered legacy upgrade copy block stays deleted", () => {
    for (const [locale, bundle] of [
      ["en", en],
      ["zh", zh],
    ] as const)
      expect(
        (bundle as Record<string, unknown>).upgrade,
        `${locale}.upgrade must stay deleted; add copy to upgradeTriggers instead`
      ).toBeUndefined();
  });
});
