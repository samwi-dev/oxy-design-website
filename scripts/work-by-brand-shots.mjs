// Work index grouped by brand: grid / list / filtered, 1440 + 390, en + zh, with overflow check.
// Usage: node scripts/work-by-brand-shots.mjs [baseUrl] [outDir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:8788';
const out = process.argv[3] || 'docs/screenshots/work-by-brand';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const width of [1440, 390]) {
  const page = await (await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } })).newPage();
  for (const lang of ['en', 'zh']) {
    await page.goto(`${base}${lang === 'zh' ? '/zh' : ''}/work/`, { waitUntil: 'load' });
    // Scroll-driven fades would leave off-screen rows blank in a full-page capture.
    await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; }' });
    await page.evaluate(async () => {
      document.querySelectorAll('img[loading=lazy]').forEach((i) => (i.loading = 'eager'));
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      scrollTo(0, 0);
      await Promise.all([...document.images].map((i) => i.complete || new Promise((r) => (i.onload = i.onerror = r))));
    });
    const shot = async (name) => {
      await page.waitForTimeout(400);
      const info = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        heads: [...document.querySelectorAll('.brand-head')].filter((h) => h.offsetParent).map((h) => h.textContent),
      }));
      console.log(lang, width, name, JSON.stringify(info));
      await page.screenshot({ path: `${out}/${name}-${lang}-${width}.jpg`, fullPage: true, quality: 70, type: 'jpeg' });
    };
    await shot('all-grid');
    await page.click('[data-set-view="list"]'); await shot('all-list');
    await page.click('[data-filter="accessories"]'); await shot('accessories-list');
    await page.click('[data-filter="all"]'); await page.click('[data-set-view="grid"]');
  }
}
await browser.close();
