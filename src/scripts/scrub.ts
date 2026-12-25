// Scroll position -> frame for components/ScrubStage.astro. The whole frame
// pack is fetched first, then drawn on a canvas: seeking a <video> per scroll
// step stalls the main thread, decoding stills ahead of time does not.
// Pack format: uint32 header length, JSON {w,h,sizes[]}, concatenated WebP.
const AHEAD = 12; // frames decoded on each side of the current one
const KEEP = 16; // bitmaps further away than this are freed
let cleanup = () => {};

const init = () => {
  cleanup();
  const stage = document.querySelector<HTMLElement>('[data-scrub]');
  if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const section = stage.parentElement!;
  const canvas = stage.querySelector('canvas')!;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const abort = new AbortController();
  const cache = new Map<number, ImageBitmap | null>(); // null: decoding
  let blobs: Blob[] = [];
  let bg = '';
  let pos = -1; // eased frame position
  let shown = -1;
  let raf = 0;
  let last = 0;
  let visible = false;

  const decode = (i: number) => {
    if (i < 0 || i >= blobs.length || cache.has(i)) return;
    cache.set(i, null);
    createImageBitmap(blobs[i]).then((b) => {
      if (abort.signal.aborted || !cache.has(i)) return b.close();
      cache.set(i, b);
    }, () => cache.delete(i));
  };

  const tick = (now: number) => {
    raf = visible ? requestAnimationFrame(tick) : 0;
    const range = section.offsetHeight - stage.offsetHeight;
    const target = Math.min(1, Math.max(0, -section.getBoundingClientRect().top / range)) * (blobs.length - 1);
    const k = 1 - Math.exp(-Math.min(now - last, 100) / 60); // ~60ms easing, frame-rate independent
    last = now;
    pos = pos < 0 || Math.abs(target - pos) < 0.5 ? target : pos + (target - pos) * k;
    const i = Math.round(pos);
    for (let d = 0; d <= AHEAD; d++) { decode(i + d); decode(i - d); }
    for (const [j, b] of cache) if (Math.abs(j - i) > KEEP) { b?.close(); cache.delete(j); }
    const bitmap = cache.get(i);
    if (!bitmap || shown === i) return;
    // Frames are on white; multiplying by the page colour bakes the background
    // in (the 'lighter' pass first lifts near-white decode noise to 255).
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(bitmap, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#020202';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    shown = i;
    stage.dataset.frame = String(i);
    stage.classList.add('is-ready');
  };

  const run = () => {
    if (raf || !visible || !blobs.length) return;
    last = performance.now();
    pos = -1;
    raf = requestAnimationFrame(tick);
  };

  const load = async () => {
    const size = matchMedia('(max-aspect-ratio: 1/1)').matches ? 'mobile' : 'desktop';
    const res = await fetch(`${stage.dataset.scrub}-${size}.bin`, { signal: abort.signal });
    if (!res.ok) return; // the poster stays
    const pack = await res.blob();
    const n = new DataView(await pack.slice(0, 4).arrayBuffer()).getUint32(0, true);
    const head: { w: number; h: number; sizes: number[] } = JSON.parse(await pack.slice(4, 4 + n).text());
    canvas.width = head.w;
    canvas.height = head.h;
    bg = getComputedStyle(stage).backgroundColor;
    let at = 4 + n;
    blobs = head.sizes.map((s) => pack.slice(at, (at += s), 'image/webp'));
    run();
  };

  const near = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    near.disconnect();
    load().catch(() => {}); // offline or navigated away: the poster stays
  }, { rootMargin: '100% 0px' });
  near.observe(section);
  const view = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });
  view.observe(section);
  cleanup = () => {
    abort.abort();
    near.disconnect();
    view.disconnect();
    cancelAnimationFrame(raf);
    cache.forEach((b) => b?.close());
    cache.clear();
  };
};
document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', () => cleanup());
