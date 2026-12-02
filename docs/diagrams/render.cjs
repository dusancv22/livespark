// Renders docs/diagrams/architecture.html to light and dark PNGs at 2x (1600 px wide).
// Usage, from the repo root:  node docs/diagrams/render.cjs
// Needs the Playwright Chromium browser:  npx playwright install chromium
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('@playwright/test');

const source = pathToFileURL(path.join(__dirname, 'architecture.html')).href;
const outDir = path.join(__dirname, '..', 'images');

(async () => {
  const browser = await chromium.launch();
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
    await page.goto(`${source}?theme=${theme}`);
    // Size the viewport to the diagram's own height so nothing outside the body is captured
    const height = await page.evaluate(() => document.body.offsetHeight);
    await page.setViewportSize({ width: 800, height });
    const out = path.join(outDir, `architecture-${theme}.png`);
    await page.screenshot({ path: out, fullPage: true });
    console.log(`wrote ${path.relative(process.cwd(), out)}`);
    await page.close();
  }
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
