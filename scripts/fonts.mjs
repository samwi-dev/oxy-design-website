// Copies IBM Plex Sans TC (split, unicode-range woff2) from node_modules into
// public/fonts/plex-tc/ and writes public/fonts/plex-tc.css.
// Only the weights the site uses (see tokens.css zh-TW block): 300/400/500.
// Runs before dev/build; output is gitignored.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('@ibm/plex-sans-tc/package.json'));
const css = readFileSync(join(pkgDir, 'css/ibm-plex-sans-tc-all.css'), 'utf8');
const WEIGHTS = new Set(['300', '400', '500']);
const outDir = 'public/fonts/plex-tc';
mkdirSync(outDir, { recursive: true });

const faces = css.match(/@font-face\s*{[^}]*}/g) ?? [];
const out = [];
for (const face of faces) {
  const weight = face.match(/font-weight:\s*(\d+)/)?.[1];
  if (!WEIGHTS.has(weight) || !face.includes('unicode-range') || !face.includes('/split/')) continue;
  const url = face.match(/url\("([^"]+\.woff2)"\)/)[1];
  const file = basename(url);
  const dest = join(outDir, file);
  if (!existsSync(dest)) copyFileSync(join(pkgDir, 'css', url), dest);
  const range = face.match(/unicode-range:\s*([^;]+);/)[1];
  out.push(`@font-face{font-family:"IBM Plex Sans TC";font-style:normal;font-weight:${weight};font-display:swap;src:url("/fonts/plex-tc/${file}") format("woff2");unicode-range:${range}}`);
}
writeFileSync('public/fonts/plex-tc.css', out.join('\n') + '\n');
console.log(`[fonts] IBM Plex Sans TC: ${out.length} faces -> ${outDir}`);
