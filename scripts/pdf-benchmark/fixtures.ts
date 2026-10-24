/**
 * PDF Benchmark — Reference Fixture Set (plan §5.9.6)
 *
 * Deterministic menus covering 3, 5, 6, 8 and 12 dishes; English, Chinese
 * and mixed; long names; long and short recipes. No randomness — the same
 * fixtures must produce byte-comparable renders across vendors and runs.
 *
 * ## Modification Guide
 * - Add dishes to DISH_POOL; fixtures slice from the pool by count.
 * - Keep every string pre-sanitized plain text (templates assume it).
 */

import type { Dish, GeneratedMenu, Recipe } from "../../src/types/menu";

export interface BenchmarkFixture {
  id: string;
  language: "en" | "cn";
  menu: GeneratedMenu;
  location: string;
  date: string;
  currency: string;
  persons: number;
}

const SHORT_RECIPE: Recipe = {
  ingredients: [
    "200g lotus root, shaved",
    "1 tbsp jasmine vinegar",
    "Sea salt",
    "Toasted sesame oil",
  ],
  steps: [
    "Shave the root paper-thin and chill in ice water.",
    "Dress with vinegar and salt just before serving.",
    "Finish with sesame oil and serve immediately.",
  ],
  cookingTime: "15 min",
  servings: "4",
  tips: "Keep the slices cold until the last moment for maximum crunch.",
};

const LONG_RECIPE: Recipe = {
  ingredients: [
    "1 whole duck (about 2.2 kg), air-dried overnight",
    "2 tbsp maltose dissolved in 100 ml warm water",
    "1 tbsp dark soy sauce",
    "1 tsp five-spice powder",
    "2 star anise, lightly crushed",
    "1 cinnamon stick",
    "3 slices old ginger",
    "2 spring onions, knotted",
    "1 tbsp Shaoxing wine",
    "1 tsp Sichuan peppercorns, toasted and ground",
    "Fruitwood charcoal (apple or cherry) for smoking",
    "Steamed lotus-leaf buns, to serve",
  ],
  steps: [
    "Blanch the duck in boiling water for 30 seconds to tighten the skin, then hang or rest uncovered in the refrigerator overnight until the skin is completely dry to the touch.",
    "Combine maltose water, dark soy and five-spice; brush over the skin in three thin coats, allowing each coat to dry for 20 minutes before applying the next.",
    "Stuff the cavity with star anise, cinnamon, ginger and spring onion; seal the cavity with a skewer.",
    "Roast at 180°C for 25 minutes, then reduce to 160°C and continue roasting for a further 35 minutes, basting with rendered fat every 10 minutes.",
    "Meanwhile, prepare the smoking rig: line a wok with foil, add the fruitwood chips, and heat until the first wisp of smoke appears.",
    "Transfer the roasted duck to a rack over the smoking wok, cover tightly, and smoke over low heat for 8 minutes. Rest for 15 minutes before carving.",
    "Carve tableside: separate the skin in sheets, slice the breast against the grain, and reserve the legs for a second service.",
    "Serve with steamed lotus-leaf buns, the pan juices skimmed and reduced, and the toasted Sichuan pepper salt on the side.",
    "For the second service, shred the legs and wok-toss with leeks and a spoon of the reduced juices.",
  ],
  cookingTime: "2 h 30 min plus overnight drying",
  servings: "4–6",
  tips: "The skin must be bone-dry before roasting — any moisture steams instead of crisps. If your oven runs hot, shield the breast with foil for the final 15 minutes. The smoking step is brief on purpose: fruitwood turns bitter past 10 minutes.",
};

interface PoolDish extends Dish {
  long?: boolean;
}

const DISH_POOL: PoolDish[] = [
  {
    name: "Lotus Root Silk",
    nameCn: "云丝藕片",
    cost: 18,
    intro: "West Lake harvest • Precision mandoline • Jasmine vapor • Stillness",
    harvestCoords: "30.2489°N, 120.1541°E",
    harvestTime: "06:00 CST",
    flavorMolecule: "Linalool",
    unitCost: "$2.40/100g",
    recipe: SHORT_RECIPE,
  },
  {
    name: "Charcoal-Kissed Duck",
    nameCn: "炭香鸭",
    cost: 42,
    intro: "Nanjing heritage • 66.7°C sous-vide 14h • Maillard crust • Resonance",
    harvestCoords: "32.0603°N, 118.7969°E",
    harvestTime: "04:30 CST",
    flavorMolecule: "2-Acetyl-1-pyrroline",
    unitCost: "$8.50/100g",
    recipe: LONG_RECIPE,
    long: true,
  },
  {
    name: "Tea-Smoked Prawns",
    nameCn: "茶熏虾",
    cost: 28,
    intro: "Dongting waters • Longjing smoke veil • Umami peak • Transcendence",
    flavorMolecule: "Dimethyl sulfide",
    unitCost: "$6.20/100g",
    recipe: SHORT_RECIPE,
  },
  {
    name: "Black Sesame Veil",
    nameCn: "黑芝麻薄纱",
    cost: 12,
    intro: "Henan terroir • Stone-ground essence • Bitter-sweet crescendo • Clarity",
    flavorMolecule: "Sesamol",
    unitCost: "$1.80/100g",
    recipe: SHORT_RECIPE,
  },
  {
    name: "Slow-Braised Abalone with Aged Tangerine Peel and Mountain Yam Emulsion",
    nameCn: "陈皮山药慢炖鲍鱼",
    cost: 68,
    intro:
      "Dalian cold currents • 48-hour braise • Citrus oleoresin lift • Patience rewarded in layers",
    flavorMolecule: "Hesperidin",
    unitCost: "$22.00/100g",
    recipe: LONG_RECIPE,
    long: true,
  },
  {
    name: "Chrysanthemum Tofu",
    nameCn: "菊花豆腐",
    cost: 16,
    intro: "Huaiyang knife work • 108 cuts • Consommé bloom • Precision",
    flavorMolecule: "Guanylate",
    unitCost: "$0.90/100g",
    recipe: SHORT_RECIPE,
  },
  {
    name: "Ember-Roasted Celeriac",
    nameCn: "炭烤根芹",
    cost: 22,
    intro: "Yunnan highlands • Ash burial 6h • Smoked bone-marrow glaze • Earth",
    flavorMolecule: "Geosmin",
    unitCost: "$1.10/100g",
    recipe: SHORT_RECIPE,
  },
  {
    name: "Osmanthus-Steamed Mandarin Fish with Fermented Rice Snow and Young Ginger Threads",
    nameCn: "桂花酒酿蒸鳜鱼",
    cost: 54,
    intro: "Taihu dawn catch • Wine-lees vapor • Floral ester bloom • Tenderness",
    flavorMolecule: "Beta-ionone",
    unitCost: "$9.80/100g",
    recipe: LONG_RECIPE,
    long: true,
  },
  {
    name: "Bamboo Pith Consommé",
    nameCn: "竹荪清汤",
    cost: 20,
    intro: "Sichuan bamboo sea • Double clarification • Mineral finish • Transparency",
    flavorMolecule: "1-Octen-3-ol",
    unitCost: "$4.60/100g",
    recipe: SHORT_RECIPE,
  },
  {
    name: "Five-Spice Lamb Rib",
    nameCn: "五香羊排",
    cost: 46,
    intro: "Inner Mongolia pasture • Cumin smoke • Fat rendering curve • Warmth",
    flavorMolecule: "4-Methyloctanoic acid",
    unitCost: "$7.20/100g",
    recipe: SHORT_RECIPE,
  },
  {
    name: "Longjing Custard",
    nameCn: "龙井奶冻",
    cost: 14,
    intro: "Meijiawu first flush • Cold infusion • Silken set • Departure",
    flavorMolecule: "Geraniol",
    unitCost: "$3.30/100g",
    recipe: SHORT_RECIPE,
  },
  {
    name: "Red-Braised Pork Belly with Twenty-Year Aged Soy and Caramelized Rock Sugar Lacquer",
    nameCn: "陈年酱油红烧肉",
    cost: 38,
    intro: "Shanghai lane houses • 3-hour lacquer • Collagen gloss • Memory",
    flavorMolecule: "Maltol",
    unitCost: "$5.40/100g",
    recipe: LONG_RECIPE,
    long: true,
  },
];

const ZH_MANIFESTO = ["晨雾穿过杭州的桑林", "炭火低语着云南高地的秘密", "季节在舌尖上化作记忆"];
const EN_MANIFESTO = [
  "Silkworms weave through Hangzhou mist at dawn",
  "Charcoal whispers secrets from Yunnan highlands below",
  "Seasons dissolve into memory upon the tongue",
];

function makeFixture(
  id: string,
  language: "en" | "cn",
  count: number,
  opts: { phrase: string; phraseCn: string; location: string }
): BenchmarkFixture {
  const dishes = DISH_POOL.slice(0, count).map((dish) =>
    id.includes("mixed") ? { ...dish, name: `${dish.name} · ${dish.nameCn}` } : dish
  );
  const totalCost = dishes.reduce((sum, d) => sum + d.cost, 0);
  return {
    id,
    language,
    location: opts.location,
    date: "2026-10-24",
    currency: "$",
    persons: 4,
    menu: {
      carteBlanche: { phrase: opts.phrase, phraseCn: opts.phraseCn, symbol: "秋之韵" },
      manifesto: language === "cn" ? ZH_MANIFESTO : EN_MANIFESTO,
      dishes,
      totalCost,
      chefsNotes:
        language === "cn"
          ? "这份菜单以水为线索，由清淡至浓烈，映照从晨雾到夜火的一日旅程。所有食材均来自两百公里以内。"
          : "This menu follows water from dawn mist to evening fire, progressing from delicate to bold. Every ingredient travels less than 200km.",
    },
  };
}

export const FIXTURES: BenchmarkFixture[] = [
  makeFixture("menu-03-en", "en", 3, {
    phrase: "Summer Lotus Reverie",
    phraseCn: "莲韵夏味",
    location: "Hangzhou",
  }),
  makeFixture("menu-05-zh", "cn", 5, {
    phrase: "Autumn Ember Table",
    phraseCn: "秋炭宴席",
    location: "上海",
  }),
  makeFixture("menu-06-mixed", "en", 6, {
    phrase: "Mist and Charcoal 雾与炭",
    phraseCn: "雾与炭",
    location: "Suzhou 苏州",
  }),
  makeFixture("menu-08-en-long", "en", 8, {
    phrase: "The Long Table of the Ninth Month",
    phraseCn: "九月长宴",
    location: "San Francisco",
  }),
  makeFixture("menu-12-zh", "cn", 12, {
    phrase: "Twelve Courses of First Frost",
    phraseCn: "霜降十二味",
    location: "北京",
  }),
];
