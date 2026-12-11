// Case-page screenshots at 1440 and 390 for the media upgrade PR.
// Usage: node scripts/media-shots.mjs <baseUrl> <outDir> [prefix]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [base, out, prefix = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const slugs = ['deck-pod-mini', 'gear-tub', 'decknavi', 'paddle-bag', 'paddle-clutch', 'deck-pod-2'];
const browser = await chromium.launch({ channel: 'chrome' });
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  for (const s of slugs) {
    await page.goto(`${base}/work/${s}/`, { waitUntil: 'load' });
    await page.evaluate(async () => {
      document.querySelectorAll('img[loading=lazy]').forEach((i) => (i.loading = 'eager'));
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); }
      scrollTo(0, 0);
      await Promise.all([...document.images].map((i) => i.complete || new Promise((r) => (i.onload = i.onerror = r))));
      await document.fonts.ready;
    });
    // Scroll-driven reveals key off the viewport, so a full-page capture would
    // show them at their start state (hidden): pin everything to its end state.
    await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; } [data-reveal], [data-split], [data-split] * { opacity: 1 !important; transform: none !important; clip-path: none !important; visibility: visible !important; }' });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${prefix}${s}-${w}.jpg`, fullPage: true, quality: 55, type: 'jpeg' });
  }
  await ctx.close();
}
await browser.close();
