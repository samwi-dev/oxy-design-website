// Responsive image variants, run before `astro build` / `astro dev`.
// Spec: docs/media-specs.md.
//
// Masters stay where Keystatic puts them (public/images/<dir>/...). For every
// master this writes WebP widths to public/_img/ (gitignored, rebuilt on each
// build) and a manifest at src/generated/images.json that the frame
// components read for srcset / width / height. Cover images of works and
// journal posts also get a 1200x630 JPG for og:image.
// Never upscales: widths above the master's own width are skipped, and the
// largest variant is the master's width capped at 2560.
// Usage: node scripts/images.mjs
import sharp from 'sharp';
import { globSync, mkdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

const LADDER = [600, 640, 1024, 1200, 1600, 2560]; // union of the full (640/1024/1600/2560) and small (600/1200) ladders
const MAX = 2560;
const QUALITY = 78;
// Per-width byte budget (docs/media-specs.md): quality steps down to 60 to fit.
const BUDGET = (w) => (w <= 1200 ? 120 : w <= 1600 ? 250 : 400) * 1024;
const OUT = 'public/_img';
const MANIFEST = 'src/generated/images.json';
const MASTERS = 'public/images/{works,journal,pages,about,home}/**/*.{webp,jpg,jpeg,png,avif}';

const fresh = (out, src) => existsSync(out) && statSync(out).mtimeMs >= statSync(src).mtimeMs;
const manifest = {};

// og:image sources: cover.src + cover.focus from works/journal front matter
const og = new Map();
for (const md of globSync('src/content/{works,journal}/*/*.md')) {
  const fm = readFileSync(md, 'utf8').replace(/\r/g, '').split(/^---$/m)[1] ?? '';
  const cover = fm.match(/^cover:\n((?:[ \t]+.*\n)+)/m)?.[1] ?? '';
  const src = cover.match(/^\s+src:\s*['"]?([^'"\n]+)/m)?.[1];
  const focus = cover.match(/^\s+focus:\s*['"]?(\d{1,3})% (\d{1,3})%/m);
  if (src) og.set(src.trim(), focus ? [Number(focus[1]), Number(focus[2])] : [50, 50]);
}

const files = globSync(MASTERS).map((f) => f.replace(/\\/g, '/'));
let made = 0;
await Promise.all(
  files.map(async (file) => {
    const url = file.slice('public'.length); // /images/works/x/y.webp
    const base = url.replace(/^\/images\//, '').replace(/\.\w+$/, '');
    const img = sharp(file);
    const { width, height } = await img.metadata();
    const top = Math.min(width, MAX);
    const widths = [...new Set([...LADDER.filter((w) => w < top), top])];
    const entry = { w: width, h: height, widths, path: `/_img/${base}` };
    for (const w of widths) {
      const out = `${OUT}/${base}-${w}.webp`;
      if (fresh(out, file)) continue;
      mkdirSync(dirname(out), { recursive: true });
      let buf;
      for (let q = QUALITY; q >= 60; q -= 6) {
        buf = await sharp(file).resize({ width: w, withoutEnlargement: true }).webp({ quality: q, effort: 5 }).toBuffer();
        if (buf.length <= BUDGET(w)) break;
      }
      writeFileSync(out, buf);
      made++;
    }
    if (og.has(url)) {
      const out = `${OUT}/${base}-og.jpg`;
      if (!fresh(out, file)) {
        // 1200x630 crop around the cover's focus point
        const [fx, fy] = og.get(url);
        const s = Math.max(1200 / width, 630 / height);
        const cw = Math.round(1200 / s), ch = Math.round(630 / s);
        const left = Math.round(Math.min(Math.max((fx / 100) * width - cw / 2, 0), width - cw));
        const topPx = Math.round(Math.min(Math.max((fy / 100) * height - ch / 2, 0), height - ch));
        await sharp(file).extract({ left, top: topPx, width: cw, height: ch }).resize(1200, 630).flatten({ background: '#ffffff' }).jpeg({ quality: 80, mozjpeg: true }).toFile(out);
        made++;
      }
      entry.og = `/_img/${base}-og.jpg`;
    }
    manifest[url] = entry;
  }),
);

mkdirSync(dirname(MANIFEST), { recursive: true });
const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(MANIFEST, JSON.stringify(sorted, null, 1) + '\n');
console.log(`images: ${files.length} masters, ${made} variants written`);
