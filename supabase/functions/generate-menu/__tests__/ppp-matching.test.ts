import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { COUNTRY_TO_REGION, PPP_ADJUSTMENTS, REGIONAL_PPP_FALLBACKS } from "../ppp-data.ts";
import { getPPPAdjustment } from "../prompt-engineer.ts";

Deno.test("P8 PPP matching: table-driven regression & substring-bug fixes", () => {
  const cases: Array<[string, number]> = [
    // Previously misrouted by substring matching
    ["Russia", 0.6],
    ["Moscow, Russia", 0.6],
    ["Belarus", 0.65],
    ["Minsk, Belarus", 0.65],
    ["Cyprus", 1.15],
    ["Nicosia, Cyprus", 1.15],
    ["North Korea", 0.75],
    ["Pyongyang, North Korea", 0.75],
    ["Mauritius", 0.6],
    ["Port Louis, Mauritius", 0.6],
    ["Niger", 0.6],
    ["Niamey, Niger", 0.6],
    ["Oman", 0.8],
    ["Muscat, Oman", 0.8],
    ["Cusco, Peru", 0.55],
    ["Busan, South Korea", 0.95],
    ["Fukuoka", 0.6],
    ["Fukuoka, Japan", 1.22],
    ["British Indian Ocean Territory", 0.6],

    // Ukraine: Kyiv/Lviv must NOT be hijacked by "uk" (1.15)
    ["Ukraine", 0.42],
    ["Kyiv, Ukraine", 0.45],
    ["Lviv, Ukraine", 0.42],

    // Austria: remains 1.12 without depending on object-key insertion order
    ["Austria", 1.12],
    ["Vienna, Austria", 1.12],
    ["Graz, Austria", 1.12],

    // 15 default English suggestions + Singapore (no regressions)
    ["Singapore", 1.28],
    ["New York City, USA", 1.0],
    ["Shanghai, China", 0.75],
    ["Osaka, Japan", 1.22],
    ["Berlin, Germany", 1.08],
    ["Mumbai, India", 0.38],
    ["London, UK", 1.2],
    ["Paris, France", 1.18],
    ["Bologna, Italy", 0.98],
    ["Melbourne, Australia", 1.18],
    ["Seoul, South Korea", 0.95],
    ["Barcelona, Spain", 0.98],
    ["Mexico City, Mexico", 0.65],
    ["Bangkok, Thailand", 0.55],
    ["Ho Chi Minh City, Vietnam", 0.42],
    ["Lima, Peru", 0.58],
  ];

  for (const [location, expected] of cases) {
    assertEquals(
      getPPPAdjustment(location),
      expected,
      `Expected getPPPAdjustment(${JSON.stringify(location)}) === ${expected}`
    );
  }
});

Deno.test(
  "P8 PPP matching (property): every key in PPP_ADJUSTMENTS resolves to its exact value for '<key>' and 'Testville, <key>'",
  () => {
    for (const [key, expected] of Object.entries(PPP_ADJUSTMENTS)) {
      assertEquals(getPPPAdjustment(key), expected, `Exact lookup failed for ${key}`);
      assertEquals(
        getPPPAdjustment(`Testville, ${key}`),
        expected,
        `City+key lookup failed for "Testville, ${key}"`
      );
    }
  }
);

Deno.test(
  "P8 PPP matching (property): every COUNTRY_TO_REGION entry is reachable (no dead entries)",
  () => {
    for (const [country, region] of Object.entries(COUNTRY_TO_REGION)) {
      const expected = REGIONAL_PPP_FALLBACKS[region] || 0.6;
      assertEquals(
        getPPPAdjustment(country),
        expected,
        `COUNTRY_TO_REGION exact lookup failed for ${country}`
      );
      assertEquals(
        getPPPAdjustment(`Testville, ${country}`),
        expected,
        `COUNTRY_TO_REGION city+country lookup failed for "Testville, ${country}"`
      );
    }
  }
);
