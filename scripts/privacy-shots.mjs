import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const base = process.argv[2];
const out = process.argv[3];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const report = [];
for (const [w, viewport] of [[1440, { width: 1440, height: 900 }], [390, { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  for (const lang of ['en', 'zh']) {
    const pre = lang === 'zh' ? '/zh' : '';
    for (const [name, path] of [['privacy', '/privacy/'], ['inquiry', '/inquiry/']]) {
      errs.length = 0;
      const res = await page.goto(base + pre + path, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(name === 'inquiry' ? 2500 : 500);
      const m = await page.evaluate(() => ({ csp: window.__csp, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, cookies: document.cookie }));
      const cookies = (await ctx.cookies()).map((c) => `${c.domain} ${c.name}`);
      report.push({ page: pre + path, w, status: res.status(), cspHeader: !!res.headers()['content-security-policy'], cspViolations: m.csp, consoleErrors: [...errs], overflow: m.sw > m.cw, cookies });
      if (name === 'privacy') await page.screenshot({ path: `${out}/privacy-${lang}-${w}.jpg`, fullPage: true, quality: 75, type: 'jpeg' });
      else {
        const form = page.locator('form[data-inquiry-form]').first();
        await form.locator('.consent').scrollIntoViewIfNeeded();
        await form.screenshot({ path: `${out}/form-${lang}-${w}.jpg`, quality: 75, type: 'jpeg' });
      }
    }
    // Contact modal over Home
    await page.goto(base + pre + '/', { waitUntil: 'load' });
    await page.click(w === 390 ? '[data-menu]' : '.nav-inq [data-inquiry]');
    if (w === 390) await page.click('#menu-sheet [data-inquiry]');
    await page.waitForSelector('[data-modal][data-open] iframe', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.locator('[data-modal][data-open] .consent').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/modal-${lang}-${w}.jpg`, quality: 75, type: 'jpeg' });
    report.push({ page: pre + '/ (modal)', w, cspViolations: await page.evaluate(() => window.__csp), consentVisible: await page.locator('[data-modal][data-open] .consent').isVisible() });
    // Footer link
    await page.goto(base + pre + '/privacy/', { waitUntil: 'load' });
    const fl = page.locator('.footer-base a');
    report.push({ page: pre + '/privacy/ footer', w, footerLink: `${await fl.textContent()} -> ${await fl.getAttribute('href')}` });
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
