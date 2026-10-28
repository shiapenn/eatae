import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  buildMenuCardPageHtml,
  buildRecipePageHtml,
  buildCompletePdfDocument,
} from "../../supabase/functions/_shared/export/templates.ts";
import { FIXTURES } from "../../scripts/pdf-benchmark/fixtures.ts";
import {
  UnifiedPdfRenderer,
  RendererError,
} from "../../supabase/functions/_shared/export/renderers.ts";
import type { PdfRenderer, RenderResult } from "../../supabase/functions/_shared/export/types.ts";

describe("Phase 5: Unified Export Templates", () => {
  const sampleOverview = {
    carteBlanche: {
      phrase: "Autumn Harvest",
      phraseCn: "金秋丰收",
      symbol: "✦",
    },
    manifesto: ["Seasonal simplicity", "Ingredients at their prime"],
    dishes: [
      {
        name: "Pan-Seared Duck Breast",
        nameCn: "香煎鸭胸",
        intro: "Crispy skin with spiced plum reduction",
        cost: 32,
      },
      {
        name: "Wild Mushroom Risotto",
        nameCn: "野菌烩饭",
        intro: "Carnaroli rice with chanterelles and aged parmesan",
        cost: 26,
      },
    ],
    totalCost: 58,
  };

  const sampleDish = {
    name: "Pan-Seared Duck Breast",
    nameCn: "香煎鸭胸",
    intro: "Crispy skin with spiced plum reduction",
    cost: 32,
    recipe: {
      ingredients: ["1 duck breast", "2 tbsp butter", "100g plums"],
      steps: [
        "Score duck skin in crosshatch pattern",
        "Sear skin-side down over medium-low heat",
        "Rest 5 minutes before slicing",
      ],
      tips: "Cold pan start renders fat evenly without burning skin.",
      cookingTime: "25 min",
      servings: 2,
    },
  };

  it("builds a clean vector menu card HTML with no emoji icons", () => {
    const html = buildMenuCardPageHtml(sampleOverview, { language: "en" });
    expect(html).toContain("Autumn Harvest");
    expect(html).toContain("Pan-Seared Duck Breast");
    expect(html).toContain("Wild Mushroom Risotto");
    expect(html).toContain("$58");

    // Emojis must NOT be present
    expect(html).not.toMatch(/[⏱👤🍽💡⚠🔸✅]/u);
  });

  it("selects correct density tier based on dish count", () => {
    // 2 dishes -> standard
    const standardHtml = buildMenuCardPageHtml(sampleOverview, { language: "en" });
    expect(standardHtml).toContain('data-density-tier="standard"');

    // 8 dishes -> compact
    const eightDishes = Array.from({ length: 8 }, (_, i) => ({
      name: `Dish ${i + 1}`,
      intro: `Intro for dish ${i + 1}`,
      cost: 20 + i,
    }));
    const compactHtml = buildMenuCardPageHtml(
      { ...sampleOverview, dishes: eightDishes },
      { language: "en" }
    );
    expect(compactHtml).toContain('data-density-tier="compact"');

    // 11 dishes -> dense
    const elevenDishes = Array.from({ length: 11 }, (_, i) => ({
      name: `Dish ${i + 1}`,
      intro: `Intro for dish ${i + 1}`,
      cost: 20 + i,
    }));
    const denseHtml = buildMenuCardPageHtml(
      { ...sampleOverview, dishes: elevenDishes },
      { language: "en" }
    );
    expect(denseHtml).toContain('data-density-tier="dense"');
  });

  it("splits long recipes (> 8 steps) into clean continuation pages without clipping", () => {
    const longRecipeDish = {
      ...sampleDish,
      recipe: {
        ...sampleDish.recipe,
        steps: Array.from({ length: 10 }, (_, i) => `Step ${i + 1}: Detailed cooking action.`),
      },
    };

    const html = buildRecipePageHtml(longRecipeDish, {
      dishIndex: 0,
      totalDishes: 1,
      language: "en",
    });

    expect(html).toContain('data-page-part="1"');
    expect(html).toContain('data-page-part="2"');
    expect(html).toContain("Continued");
    expect(html).not.toMatch(/[⏱👤🍽💡⚠🔸✅]/u);
  });

  it("builds a single-dish recipe page with inline SVG icons instead of emoji", () => {
    const html = buildRecipePageHtml(sampleDish, {
      dishIndex: 0,
      totalDishes: 2,
      language: "en",
    });
    expect(html).toContain("Pan-Seared Duck Breast");
    expect(html).toContain("Score duck skin");
    expect(html).toContain("Cold pan start renders fat");
    expect(html).toContain("<svg"); // Inline SVG vector icons
    expect(html).not.toMatch(/[⏱👤🍽💡⚠🔸✅]/u);
  });

  it("wraps pages in self-contained A4 document with font-readiness signal", () => {
    const cardHtml = buildMenuCardPageHtml(sampleOverview);
    const docHtml = buildCompletePdfDocument([cardHtml], "Test Export");
    expect(docHtml).toContain("<!DOCTYPE html>");
    expect(docHtml).toContain("@page");
    expect(docHtml).toContain("210mm 297mm");
    expect(docHtml).toContain("data-fonts-ready");
  });

  it("verifies all reference benchmark fixtures (3, 5, 6, 8, 12 dishes) produce strictly 1-page menu cards with zero emoji", () => {
    for (const fixture of FIXTURES) {
      const overview = {
        carteBlanche: fixture.menu.carteBlanche,
        manifesto: fixture.menu.manifesto,
        dishes: fixture.menu.dishes.map((d) => ({
          name: d.name,
          nameCn: d.nameCn,
          intro: d.intro,
          cost: d.cost,
        })),
        totalCost: fixture.menu.totalCost,
      };

      const cardHtml = buildMenuCardPageHtml(overview, {
        language: fixture.language === "cn" ? "zh" : "en",
      });

      // Strictly 1 A4 page
      const pageCount = (cardHtml.match(/class="pdf-page"/g) || []).length;
      expect(pageCount).toBe(1);

      // No emojis in output
      expect(cardHtml).not.toMatch(/[⏱👤🍽💡⚠🔸✅]/u);

      // Recipe pages have no emojis
      fixture.menu.dishes.forEach((dish, idx) => {
        const recipeHtml = buildRecipePageHtml(dish, {
          dishIndex: idx,
          totalDishes: fixture.menu.dishes.length,
          language: fixture.language === "cn" ? "zh" : "en",
        });
        expect(recipeHtml).not.toMatch(/[⏱👤🍽💡⚠🔸✅]/u);
      });
    }
  });
});

describe("Phase 5: UnifiedPdfRenderer Resilient Fallback & Pacing", () => {
  let primaryMock: PdfRenderer;
  let fallbackMock: PdfRenderer;

  beforeEach(() => {
    primaryMock = {
      name: "mock-primary",
      available: vi.fn().mockReturnValue(true),
      render: vi.fn(),
    };
    fallbackMock = {
      name: "mock-fallback",
      available: vi.fn().mockReturnValue(true),
      render: vi.fn(),
    };
  });

  it("uses primary renderer when successful", async () => {
    const fakePdfBytes = new TextEncoder().encode("%PDF-1.4 test");
    const fakeResult: RenderResult = {
      data: fakePdfBytes,
      mimeType: "application/pdf",
      durationMs: 400,
      rendererName: "mock-primary",
    };
    vi.mocked(primaryMock.render).mockResolvedValue(fakeResult);

    const unified = new UnifiedPdfRenderer(primaryMock, fallbackMock);
    const result = await unified.render("<html></html>");

    expect(result.rendererName).toBe("mock-primary");
    expect(primaryMock.render).toHaveBeenCalledTimes(1);
    expect(fallbackMock.render).not.toHaveBeenCalled();
  });

  it("falls back to secondary renderer on Cloudflare 429 throttling", async () => {
    vi.mocked(primaryMock.render).mockRejectedValue(
      new RendererError("mock-primary", 429, "5", "Throttled")
    );

    const fakePdfBytes = new TextEncoder().encode("%PDF-1.4 fallback");
    const fakeResult: RenderResult = {
      data: fakePdfBytes,
      mimeType: "application/pdf",
      durationMs: 700,
      rendererName: "mock-fallback",
    };
    vi.mocked(fallbackMock.render).mockResolvedValue(fakeResult);

    const unified = new UnifiedPdfRenderer(primaryMock, fallbackMock);
    const result = await unified.render("<html></html>");

    expect(result.rendererName).toBe("mock-fallback");
    expect(primaryMock.render).toHaveBeenCalledTimes(1);
    expect(fallbackMock.render).toHaveBeenCalledTimes(1);
  });

  it("falls back on 408 timeout", async () => {
    vi.mocked(primaryMock.render).mockRejectedValue(
      new RendererError("mock-primary", 408, null, "Timeout")
    );

    const fakePdfBytes = new TextEncoder().encode("%PDF-1.4 fallback-timeout");
    vi.mocked(fallbackMock.render).mockResolvedValue({
      data: fakePdfBytes,
      mimeType: "application/pdf",
      durationMs: 800,
      rendererName: "mock-fallback",
    });

    const unified = new UnifiedPdfRenderer(primaryMock, fallbackMock);
    const result = await unified.render("<html></html>");

    expect(result.rendererName).toBe("mock-fallback");
  });

  it("throws RendererError when all available renderers fail", async () => {
    vi.mocked(primaryMock.render).mockRejectedValue(
      new RendererError("mock-primary", 500, null, "Primary failure")
    );
    vi.mocked(fallbackMock.render).mockRejectedValue(
      new RendererError("mock-fallback", 503, null, "Fallback failure")
    );

    const unified = new UnifiedPdfRenderer(primaryMock, fallbackMock);
    await expect(unified.render("<html></html>")).rejects.toThrow(RendererError);
  });
});
