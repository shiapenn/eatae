import { chromium } from "playwright";
import { existsSync } from "node:fs";

// Use a local Chrome only when present; otherwise Playwright's bundled Chromium (Linux/CI).
const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

interface ViewportResult {
  viewport: string;
  modalHeight: number;
  viewportHeight: number;
  contentScrollHeight: number;
  contentClientHeight: number;
  isScrollable: boolean;
  provenanceBottom: number;
  footerTop: number;
  isProvenanceAboveFooter: boolean;
  clearancePx: number;
}

export async function runBrowserScrollTests(): Promise<ViewportResult[]> {
  const browser = await chromium.launch({
    ...(existsSync(MAC_CHROME) ? { executablePath: MAC_CHROME } : {}),
    headless: true,
  });

  const viewports = [
    { name: "Desktop 1440x900", width: 1440, height: 900 },
    { name: "Laptop 1024x700", width: 1024, height: 700 },
    { name: "Mobile 375x667", width: 375, height: 667 },
  ];

  const results: ViewportResult[] = [];

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
    });
    const page = await context.newPage();

    // Render HTML page matching exact RecipeModal styling and DOM structure
    await page.setContent(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: sans-serif; background: #222; }
          .fixed-backdrop { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; padding: 1rem; }
          .modal-container {
            position: relative;
            background: #faf8f5;
            border-radius: 0.5rem;
            width: 100%;
            max-width: 42rem;
            max-height: 90vh;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            box-shadow: 0 25px 50px -12px rgba(0,0,0,0.25);
          }
          @supports (height: 100dvh) {
            .modal-container {
              max-height: 90dvh;
            }
          }
          .modal-header {
            flex-shrink: 0;
            background: #faf8f5;
            border-bottom: 1px solid rgba(120, 113, 108, 0.1);
            padding: 1rem 1.5rem;
            display: flex;
            justify-content: space-between;
            align-items: center;
            z-index: 10;
          }
          .safety-banner {
            flex-shrink: 0;
            background: #fefce8;
            border-bottom: 1px solid rgba(234, 179, 8, 0.2);
            padding: 0.75rem 1rem;
            font-size: 0.8125rem;
          }
          .modal-content {
            flex: 1 1 0%;
            min-height: 0;
            overflow-y: auto;
            padding: 1.5rem 1.5rem 2rem 1.5rem;
          }
          .modal-footer {
            flex-shrink: 0;
            background: #faf8f5;
            border-top: 1px solid rgba(120, 113, 108, 0.1);
            padding: 1rem 1.5rem;
            z-index: 10;
          }
          .btn {
            display: block;
            width: 100%;
            padding: 0.75rem;
            background: #111;
            color: #fff;
            border: none;
            border-radius: 0.375rem;
            text-align: center;
          }
          .section { margin-bottom: 1.5rem; }
          .provenance {
            border-top: 1px solid rgba(120, 113, 108, 0.1);
            padding-top: 1rem;
            font-size: 0.75rem;
            color: #78716c;
          }
        </style>
      </head>
      <body>
        <div class="fixed-backdrop">
          <div id="modal" class="modal-container">
            <div id="header" class="modal-header">
              <h2>Pan-Seared Duck Breast</h2>
              <button>&times;</button>
            </div>
            <div id="banner" class="safety-banner">
              Safety First: AI-generated recipes must be verified before consumption. Check all temperatures.
            </div>
            <div id="content" class="modal-content">
              <div class="section">
                <p>Introductory notes about the dish, culinary tradition, texture and flavor balance.</p>
              </div>
              <div class="section">
                <h3>Ingredients</h3>
                <ul>
                  <li>1 Duck breast (approx 350g)</li>
                  <li>10g Juniper berries, crushed</li>
                  <li>2 tbsp Heather honey</li>
                  <li>50ml Aged balsamic vinegar</li>
                  <li>2 sprigs Fresh thyme</li>
                  <li>Flaky sea salt and cracked black pepper</li>
                  <li>200g Baby parsnips, halved</li>
                  <li>1 tbsp Duck fat</li>
                </ul>
              </div>
              <div class="section">
                <h3>Instructions</h3>
                <ol>
                  <li>Score duck skin in fine diamond pattern without cutting into the flesh.</li>
                  <li>Season aggressively with salt and freshly cracked black pepper.</li>
                  <li>Place skin-side down in cold cast-iron skillet over medium-low heat.</li>
                  <li>Render fat slowly for 8-10 minutes, spooning away excess fat continuously.</li>
                  <li>Flip and cook flesh side for 3-4 minutes to internal temp of 54°C (130°F).</li>
                  <li>Glaze with honey and juniper reduction during final minute.</li>
                  <li>Rest on warm wooden cutting board for 8-10 minutes before carving.</li>
                </ol>
              </div>
              <div class="section">
                <h3>Chef's Tips</h3>
                <p>Always start skin down in a completely cold skillet. This ensures optimal rendering without burning.</p>
              </div>
              <div id="provenance" class="provenance">
                <h3>PROVENANCE</h3>
                <p>Origin: 45.7640° N, 4.8357° E • Season: Autumn Harvest • Key: Guaiacol & Eugenol</p>
              </div>
            </div>
            <div id="footer" class="modal-footer">
              <button class="btn">Close Recipe</button>
            </div>
          </div>
        </div>
      </body>
      </html>
    `);

    // Wait for layout
    await page.waitForSelector("#provenance");

    // Measure and scroll in real browser DOM
    const measurement = await page.evaluate(() => {
      const modal = document.getElementById("modal");
      const content = document.getElementById("content");
      const footer = document.getElementById("footer");
      const provenance = document.getElementById("provenance");
      if (!modal || !content || !footer || !provenance) {
        throw new Error("Recipe layout elements are missing");
      }

      const isScrollable = content.scrollHeight > content.clientHeight;

      // Scroll content all the way to the bottom
      content.scrollTop = content.scrollHeight;

      const modalRect = modal.getBoundingClientRect();
      const footerRect = footer.getBoundingClientRect();
      const provenanceRect = provenance.getBoundingClientRect();

      const clearance = footerRect.top - provenanceRect.bottom;

      return {
        modalHeight: modalRect.height,
        viewportHeight: window.innerHeight,
        contentScrollHeight: content.scrollHeight,
        contentClientHeight: content.clientHeight,
        isScrollable,
        provenanceBottom: provenanceRect.bottom,
        footerTop: footerRect.top,
        isProvenanceAboveFooter: provenanceRect.bottom <= footerRect.top,
        clearancePx: Math.round(clearance),
      };
    });

    results.push({
      viewport: vp.name,
      ...measurement,
    });

    await context.close();
  }

  await browser.close();
  return results;
}

if (import.meta.url.endsWith(process.argv[1])) {
  runBrowserScrollTests()
    .then((results) => {
      console.log("=== PLAYWRIGHT REAL-BROWSER SCROLL VERIFICATION ===");
      for (const r of results) {
        console.log(`\nViewport: ${r.viewport}`);
        console.log(`  Modal height: ${r.modalHeight}px / Viewport: ${r.viewportHeight}px`);
        console.log(
          `  Content scrollHeight: ${r.contentScrollHeight}px vs clientHeight: ${r.contentClientHeight}px`
        );
        console.log(`  Is scrollable: ${r.isScrollable}`);
        console.log(
          `  Provenance bottom: ${r.provenanceBottom.toFixed(1)}px | Footer top: ${r.footerTop.toFixed(1)}px`
        );
        console.log(`  Clearance above footer: ${r.clearancePx}px`);
        console.log(
          `  PASS (Provenance fully visible above footer): ${r.isProvenanceAboveFooter && r.clearancePx >= 0}`
        );
      }
    })
    .catch((err) => {
      console.error("Browser test failed:", err);
      process.exit(1);
    });
}
