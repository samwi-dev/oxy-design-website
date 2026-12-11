// End-to-end check of inquiry attachments: paste a screenshot (Ctrl/Cmd+V),
// choose a PDF, submit; plus text paste, rejected files, 390 overflow, zh, modal.
// Needs a running site whose Turnstile is the always-pass test key (local
// `npm run preview` or a Workers Builds preview). Usage:
//   node scripts/inquiry-upload-test.mjs [baseUrl=http://127.0.0.1:8788] [outDir=docs/screenshots/inquiry-upload]
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] || 'http://127.0.0.1:8788';
const out = process.argv[3] || 'docs/screenshots/inquiry-upload';
mkdirSync(out, { recursive: true });

const png = await sharp({ create: { width: 320, height: 200, channels: 3, background: '#e8501e' } })
  .composite([{ input: Buffer.from('<svg width="320" height="200"><text x="20" y="110" font-size="28" fill="#fff" font-family="monospace">pasted screenshot</text></svg>') }])
  .png().toBuffer();
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

const browser = await chromium.launch();
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };

// Real keyboard paste: put the PNG on the clipboard, focus, press Ctrl/Cmd+V.
async function pasteImage(page, selector) {
  await page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }, png.toString('base64'));
  await page.focus(selector);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
}

async function fill(page, scope = '') {
  await page.fill(`${scope} input[name=name]`, 'Upload Test');
  await page.fill(`${scope} input[name=email]`, 'test@example.com');
  await page.fill(`${scope} input[name=company]`, 'QA');
}

for (const [w, viewport] of [[1440, { width: 1440, height: 1000 }], [390, { width: 390, height: 844 }]]) {
  for (const lang of ['en', 'zh']) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    const pre = lang === 'zh' ? '/zh' : '';
    await page.goto(`${base}${pre}/inquiry/`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const form = '.inq-page form';
    await fill(page, form);

    // Text paste into the message stays text.
    await page.evaluate(() => navigator.clipboard.writeText('Pasted text line'));
    await page.focus(`${form} textarea[name=message]`);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
    check(`${lang} ${w} text paste`, (await page.inputValue(`${form} textarea[name=message]`)) === 'Pasted text line'
      && (await page.locator(`${form} [data-file-list] li`).count()) === 0);
    await page.fill(`${form} textarea[name=message]`, `Automated upload test (${lang} ${w}): pasted PNG + PDF.`);

    // Image paste while focus is in a text field (no text on clipboard) and on the drop zone.
    await pasteImage(page, `${form} input[name=company]`);
    await page.setInputFiles(`${form} [data-file-input]`, { name: 'tech-pack.pdf', mimeType: 'application/pdf', buffer: pdf });
    check(`${lang} ${w} paste + pick`, (await page.locator(`${form} [data-file-list] li`).count()) === 2);

    // Rejected type and size; then remove via keyboard.
    await page.setInputFiles(`${form} [data-file-input]`, [
      { name: 'run.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') },
      { name: 'huge.zip', mimeType: 'application/zip', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) },
    ]);
    const err = await page.textContent(`${form} [data-file-error]`);
    check(`${lang} ${w} rejects type/size`, (await page.locator(`${form} [data-file-list] li`).count()) === 2 && err.includes('run.exe') && err.includes('huge.zip'), err);
    if (lang === 'en' && w === 1440) await page.locator(form).screenshot({ path: `${out}/errors-en-1440.png` });

    await pasteImage(page, `${form} [data-drop]`);
    check(`${lang} ${w} paste on drop zone`, (await page.locator(`${form} [data-file-list] li`).count()) === 3);
    await page.locator(`${form} [data-file-list] li:last-child .x`).focus();
    await page.keyboard.press('Enter');
    check(`${lang} ${w} remove`, (await page.locator(`${form} [data-file-list] li`).count()) === 2);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${lang} ${w} no horizontal overflow`, overflow <= 0, `${overflow}px`);
    await page.locator(form).screenshot({ path: `${out}/files-${lang}-${w}.png` });

    // Submit (Turnstile test key passes on its own).
    await page.waitForFunction((f) => document.querySelector(`${f} [data-turnstile]`)?.dataset.token, form, { timeout: 30000 });
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/inquiry')),
      page.click(`${form} [data-submit]`),
    ]);
    const body = await res.json();
    check(`${lang} ${w} submit multipart`, res.status() === 200 && body.ok, JSON.stringify(body));
    await page.waitForSelector(`${form} [data-sent]:not([hidden])`);
    await page.locator(form).screenshot({ path: `${out}/sent-${lang}-${w}.png` });
    await ctx.close();
  }
}

// Text-only inquiry through the modal stays JSON and works as before.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  await page.goto(`${base}/#inquiry`, { waitUntil: 'load' });
  const form = '#inquiry form';
  await page.waitForSelector(`${form} input[name=name]`, { state: 'visible' });
  await fill(page, form);
  await page.fill(`${form} textarea[name=message]`, 'Automated text-only test via modal.');
  await pasteImage(page, `${form} [data-drop]`);
  await page.locator('#inquiry .modal-box').screenshot({ path: `${out}/modal-en-1440.png` });
  await page.locator(`${form} [data-file-list] li .x`).click();
  await page.waitForFunction((f) => document.querySelector(`${f} [data-turnstile]`)?.dataset.token, form, { timeout: 30000 });
  const [req, res] = await Promise.all([
    page.waitForRequest((r) => r.url().endsWith('/api/inquiry')),
    page.waitForResponse((r) => r.url().endsWith('/api/inquiry')),
    page.click(`${form} [data-submit]`),
  ]);
  const body = await res.json();
  check('modal text-only JSON', res.status() === 200 && body.ok && req.headers()['content-type']?.includes('application/json'), JSON.stringify(body));
  await ctx.close();
}

// Server-side checks without the browser's own limits.
{
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: 'x', email: 'x@example.com', message: 'x', 'cf-turnstile-response': 'none' })) fd.append(k, v);
  fd.append('files', new Blob(['MZ']), 'evil.exe');
  const r = await fetch(`${base}/api/inquiry`, { method: 'POST', body: fd });
  const j = await r.json();
  check('server rejects type before Turnstile', r.status === 422 && j.errors?.files === 'type', JSON.stringify(j));
  const fd2 = new FormData();
  for (const [k, v] of Object.entries({ name: 'x', email: 'x@example.com', message: 'x', 'cf-turnstile-response': 'none' })) fd2.append(k, v);
  for (let i = 0; i < 6; i++) fd2.append('files', new Blob(['%PDF']), `${i}.pdf`);
  const r2 = await fetch(`${base}/api/inquiry`, { method: 'POST', body: fd2 });
  check('server rejects 6 files', r2.status === 422 && (await r2.json()).errors?.files === 'too_many');
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
