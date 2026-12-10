// Generates PLACEHOLDER images (not real Oxy work) so every frame slot is
// exercised. Replace them by uploading real photos in Keystatic.
// Usage: node scripts/make-placeholders.mjs
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const tag = (w, h, label) => {
  const s = Math.round(Math.min(w, h) / 48);
  return `<g font-family="monospace" font-size="${s}" letter-spacing="${s * 0.12}" fill="rgba(244,242,232,.72)">
    <text x="${s * 2}" y="${h - s * 2}">[ PLACEHOLDER · ${label} · ${w}×${h} ]</text>
    <text x="${w - s * 2}" y="${s * 3}" text-anchor="end">NOT REAL WORK</text></g>`;
};

// Abstract "object on a surface" scene: gradient room + soft shadow + rounded body.
function scene(w, h, { hue, x = 0.62, y = 0.45, label, dark = true }) {
  const cx = w * x, cy = h * y, bw = Math.min(w, h) * 0.34, bh = bw * 1.25;
  const bg1 = dark ? `hsl(${hue} 8% 26%)` : `hsl(${hue} 14% 84%)`;
  const bg2 = dark ? `hsl(${hue} 6% 8%)` : `hsl(${hue} 10% 64%)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <radialGradient id="g" cx="${x}" cy="${y}" r="0.9"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></radialGradient>
    <linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 30% 62%)"/><stop offset="1" stop-color="hsl(${hue} 34% 30%)"/></linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="${bw * 0.08}"/></filter>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <rect x="0" y="${cy + bh * 0.55}" width="${w}" height="${h}" fill="rgba(0,0,0,.18)"/>
  <ellipse cx="${cx}" cy="${cy + bh * 0.55}" rx="${bw * 0.62}" ry="${bw * 0.1}" fill="rgba(0,0,0,.5)" filter="url(#blur)"/>
  <rect x="${cx - bw / 2}" y="${cy - bh / 2}" width="${bw}" height="${bh}" rx="${bw * 0.18}" fill="url(#b)"/>
  <rect x="${cx - bw * 0.36}" y="${cy - bh * 0.18}" width="${bw * 0.72}" height="${bh * 0.36}" rx="${bw * 0.08}" fill="rgba(0,0,0,.16)"/>
  <rect x="${cx - bw * 0.04}" y="${cy - bh * 0.62}" width="${bw * 0.08}" height="${bh * 0.2}" rx="${bw * 0.03}" fill="#f0673d"/>
  <circle cx="${cx}" cy="${cy}" r="${Math.min(w, h) * 0.006}" fill="#f0673d"/>
  ${tag(w, h, label)}
</svg>`;
}

function diagram(w, h, label) {
  const lines = Array.from({ length: 6 }, (_, i) => {
    const px = w * (0.12 + i * 0.13);
    return `<rect x="${px}" y="${h * 0.22}" width="${w * 0.1}" height="${h * (0.32 + (i % 3) * 0.12)}" rx="6" fill="none" stroke="#161513" stroke-width="2"/>
      <text x="${px}" y="${h * 0.18}" font-family="monospace" font-size="${h / 30}" fill="#ad401c">P${String(i + 1).padStart(2, '0')}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="#f1efe8"/>
  <g stroke="rgba(22,21,19,.12)">${Array.from({ length: 24 }, (_, i) => `<line x1="${(w / 24) * i}" y1="0" x2="${(w / 24) * i}" y2="${h}"/>`).join('')}</g>
  ${lines}
  <line x1="${w * 0.08}" y1="${h * 0.86}" x2="${w * 0.92}" y2="${h * 0.86}" stroke="#f0673d" stroke-width="3" stroke-dasharray="10 8"/>
  <text x="${w * 0.08}" y="${h * 0.94}" font-family="monospace" font-size="${h / 32}" fill="rgba(22,21,19,.62)">[ PLACEHOLDER DIAGRAM · ${label} · NOT REAL WORK ]</text>
</svg>`;
}

async function out(path, svg, q = 72) {
  mkdirSync(dirname(path), { recursive: true });
  if (path.endsWith('.svg')) return writeFileSync(path, svg);
  await sharp(Buffer.from(svg)).jpeg({ quality: q, mozjpeg: true }).toFile(path);
  console.log('wrote', path);
}

const W = 'public/images/works';
const H = 'public/images/home';
const A = 'public/images/about';
const J = 'public/images/journal';
const jobs = [
  [`${H}/hero.jpg`, scene(2400, 1500, { hue: 24, x: 0.66, y: 0.42, label: 'HOME HERO' })],
  [`${H}/hero-portrait.jpg`, scene(1000, 2000, { hue: 24, x: 0.5, y: 0.4, label: 'HOME HERO PORTRAIT' })],
  [`${H}/process-01.jpg`, scene(1200, 900, { hue: 40, x: 0.4, label: 'PROCESS 01', dark: false })],
  [`${H}/process-02.jpg`, scene(1200, 900, { hue: 200, x: 0.55, label: 'PROCESS 02', dark: false })],
  [`${H}/process-03.jpg`, scene(1200, 900, { hue: 100, x: 0.6, label: 'PROCESS 03', dark: false })],
  [`${A}/hero.jpg`, scene(2400, 1500, { hue: 30, x: 0.3, y: 0.5, label: 'STUDIO' })],
  // journal: field-notes-01 (placeholder post)
  [`${J}/field-notes-01/cover.jpg`, scene(2400, 1500, { hue: 60, x: 0.4, y: 0.45, label: 'JOURNAL COVER' })],
  [`${J}/field-notes-01/workbench.jpg`, scene(1500, 1000, { hue: 60, x: 0.55, label: 'WORKBENCH', dark: false })],
  [`${J}/field-notes-01/street.jpg`, scene(2400, 1500, { hue: 180, x: 0.6, y: 0.5, label: 'JOURNAL STREET' })],
  [`${J}/field-notes-01/swatch-a.jpg`, scene(1200, 900, { hue: 30, x: 0.45, label: 'SWATCH A', dark: false })],
  [`${J}/field-notes-01/swatch-b.jpg`, scene(1200, 900, { hue: 250, x: 0.55, label: 'SWATCH B', dark: false })],
  // carry-01: every slot
  [`${W}/carry-01/cover.jpg`, scene(2400, 1500, { hue: 18, x: 0.7, y: 0.38, label: 'CARRY 01 COVER' })],
  [`${W}/carry-01/cover-portrait.jpg`, scene(1000, 2000, { hue: 18, x: 0.5, y: 0.42, label: 'CARRY 01 PORTRAIT' })],
  [`${W}/carry-01/field.jpg`, scene(2400, 1500, { hue: 90, x: 0.45, y: 0.55, label: 'CARRY 01 FIELD' })],
  [`${W}/carry-01/pattern.svg`, diagram(1500, 1000, 'CARRY 01 PATTERN')],
  [`${W}/carry-01/stitch.jpg`, scene(1200, 900, { hue: 18, x: 0.4, y: 0.5, label: 'FIG 02 DETAIL', dark: false })],
  [`${W}/carry-01/buckle.jpg`, scene(1200, 900, { hue: 18, x: 0.6, y: 0.5, label: 'FIG 03 DETAIL', dark: false })],
  // liner-system
  [`${W}/liner-system/cover.jpg`, scene(2400, 1500, { hue: 210, x: 0.35, y: 0.45, label: 'LINER SYSTEM COVER' })],
  [`${W}/liner-system/layers.jpg`, scene(1500, 1000, { hue: 210, x: 0.5, label: 'LAYERS', dark: false })],
  [`${W}/liner-system/studio.jpg`, scene(2400, 1500, { hue: 230, x: 0.6, y: 0.5, label: 'LINER STUDIO' })],
  // oem-daypack (archive, not featured)
  [`${W}/oem-daypack/cover.jpg`, scene(2400, 1500, { hue: 140, x: 0.5, y: 0.45, label: 'OEM DAYPACK COVER' })],
  [`${W}/oem-daypack/sample.jpg`, scene(1200, 900, { hue: 140, x: 0.45, label: 'SAMPLE', dark: false })],
  [`${W}/oem-daypack/qc.jpg`, scene(1200, 900, { hue: 140, x: 0.55, label: 'QC', dark: false })],
];
for (const [p, svg] of jobs) await out(p, svg);
