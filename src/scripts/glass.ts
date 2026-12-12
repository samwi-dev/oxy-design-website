// EXPERIMENT: real refractive glass (vendored amazing-glass core) on top of the
// existing frosted elements. Progressive enhancement: only Chromium without
// reduced-motion / reduced-transparency loads it; everyone else keeps the CSS look.
type G = { destroy(): void; el: HTMLElement };
const SELECTORS = [
  '.pill', '.tagline-panel', '.btn:not(.solid)', '.toggle', '.chips label',
  '.inq-panel', '.inq-head .x',
].join(',');

const chromium = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } })
  .userAgentData?.brands.some((b) => /Chromium|Google Chrome|Microsoft Edge/.test(b.brand)) ?? false;
const enabled = () =>
  chromium && !location.search.includes('ag-fallback') &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches &&
  !matchMedia('(prefers-reduced-transparency: reduce)').matches;

const live = new Set<G>();
let mod: Promise<typeof import('../vendor/amazing-glass/core.js')> | null = null;

export async function initGlass() {
  if (!enabled()) return;
  for (const g of live) if (!g.el.isConnected) { g.destroy(); live.delete(g); }
  const els = [...document.querySelectorAll<HTMLElement>(SELECTORS)].filter((el) => !el.classList.contains('ag-glass'));
  if (!els.length) return;
  mod ??= import('../vendor/amazing-glass/core.js');
  const { Glass } = await mod;
  document.documentElement.classList.add('ag-on');
  for (const el of els) {
    if (!el.isConnected || el.classList.contains('ag-glass')) continue;
    live.add(new Glass(el, { variant: 'regular', params: el.matches('.inq-panel') ? { blur: 14 } : { blur: 6 } }) as G);
  }
}
