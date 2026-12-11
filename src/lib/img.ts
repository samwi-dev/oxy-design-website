// Responsive image attributes from the manifest written by scripts/images.mjs
// (runs before every build / dev). Spec: docs/media-specs.md.
// An image missing from the manifest (e.g. a Keystatic upload during
// `astro dev` before a restart) falls back to its plain src.
type Entry = { w: number; h: number; widths: number[]; path: string; og?: string };
const found = import.meta.glob<Record<string, Entry>>('../generated/images.json', { eager: true, import: 'default' });
const manifest: Record<string, Entry> = Object.values(found)[0] ?? {};

/** Full-bleed showcase ladder (frame-full): fallback src is the 1600 width. */
export const FULL = { widths: [640, 1024, 1600, 2560], fallback: 1600 };
/** Small explanatory ladder (frame-inline-m / -s). */
export const SMALL = { widths: [600, 1200], fallback: 1200 };

export type Responsive = { src: string; srcset?: string; width?: number; height?: number; ratio?: string };

export function responsive(src: string, ladder: typeof FULL): Responsive {
  const e = manifest[src];
  if (!e) return { src };
  const max = Math.max(...ladder.widths);
  const avail = e.widths.filter((w) => w <= max);
  const top = Math.max(...avail); // master narrower than the ladder: its own width
  const ws = [...new Set([...avail.filter((w) => ladder.widths.includes(w)), top])].sort((a, b) => a - b);
  const fb = ws.filter((w) => w <= ladder.fallback).at(-1) ?? ws[0];
  const at = (w: number) => `${e.path}-${w}.webp`;
  return {
    src: at(fb),
    srcset: ws.map((w) => `${at(w)} ${w}w`).join(', '),
    width: top,
    height: Math.round((e.h * top) / e.w),
    ratio: `${e.w}/${e.h}`,
  };
}

/** `sizes` for an object-fit:cover frame of 100vw x 100vh: width-bound when the
 *  viewport is wider than the image, otherwise the image overflows sideways. */
export const fullSizes = (r: Responsive) => (r.ratio ? `(min-aspect-ratio: ${r.ratio}) 100vw, calc(100vh * ${r.ratio.replace('/', ' / ')})` : '100vw');

/** og:image: the 1200x630 JPG made for covers, else the image itself. */
export const ogImage = (src: string) => manifest[src]?.og ?? src;
