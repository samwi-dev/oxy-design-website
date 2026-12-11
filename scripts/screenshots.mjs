// Screenshots of key pages at 1440 and 390, zh + en, plus an end-to-end
// inquiry submission through the modal (Turnstile test keys).
// Needs `npm run preview` (wrangler dev) running. Usage:
//   node scripts/screenshots.mjs [baseUrl=http://127.0.0.1:8788] [outDir=docs/screenshots]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] || 'http://127.0.0.1:8788';
const out = process.argv[3] || 'docs/screenshots';
mkdirSync(out, { recursive: true });

const sizes = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } };
const pages = { home: '/', work: '/work/', case: '/work/deck-pod-mini/', journal: '/journal/', post: '/journal/field-notes-01/', inquiry: '/inquiry/' };
const browser = await chromium.launch();

for (const [w, viewport] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  for (const lang of ['en', 'zh']) {
    const pre = lang === 'zh' ? '/zh' : '';
    for (const [name, path] of Object.entries(pages)) {
      await page.goto(base + pre + path, { waitUntil: 'load' });
      // Lazy images below the fold would be blank in a full-page capture.
      await page.evaluate(async () => {
        document.querySelectorAll('img[loading=lazy]').forEach((i) => (i.loading = 'eager'));
        for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
        scrollTo(0, 0);
        await Promise.all([...document.images].map((i) => i.complete || new Promise((r) => (i.onload = i.onerror = r))));
        await document.fonts.ready;
      });
      await page.waitForTimeout(name === 'inquiry' ? 2500 : 300);
      await page.screenshot({ path: `${out}/${name}-${lang}-${w}.jpg`, fullPage: name !== 'inquiry', quality: 70, type: 'jpeg' });
    }
    // Inquiry modal over Home
    await page.goto(base + pre + '/', { waitUntil: 'load' });
    await page.click(w === '390' ? '[data-menu]' : '.nav-inq [data-inquiry]');
    if (w === '390') await page.click('#menu-sheet [data-inquiry]');
    await page.waitForSelector('[data-modal][data-open] iframe', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/modal-${lang}-${w}.jpg`, quality: 70, type: 'jpeg' });
  }
  await ctx.close();
}

// End-to-end: submit through the modal (en, desktop) and capture the result.
const ctx = await browser.newContext({ viewport: sizes[1440] });
const page = await ctx.newPage();
await page.goto(base + '/#inquiry', { waitUntil: 'load' });
const f = page.locator('[data-modal] form');
await f.locator('[name=name]').fill('E2E test');
await f.locator('[name=email]').fill('e2e@example.com');
await f.locator('[name=company]').fill('Playwright');
await f.locator('label:has(input[value=brand])').click();
await f.locator('[name=message]').fill('End-to-end test from the inquiry modal (Turnstile test key).');
await page.waitForFunction(() => document.querySelector('[data-modal] [data-turnstile]')?.dataset.token, null, { timeout: 30000 });
const [resp] = await Promise.all([page.waitForResponse('**/api/inquiry'), f.locator('[data-submit]').click()]);
console.log('submit:', resp.status(), await resp.text());
await page.waitForSelector('[data-modal] [data-sent]:not([hidden])');
await page.screenshot({ path: `${out}/modal-sent-en-1440.jpg`, quality: 70, type: 'jpeg' });
await browser.close();
