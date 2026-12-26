// Scroll position -> frame for components/ScrubStage.astro. The whole frame
// pack is fetched first, then drawn on a canvas: seeking a <video> per scroll
// step stalls the main thread, decoding stills ahead of time does not.
// Pack format: uint32 header length, JSON {w,h,sizes[]}, concatenated WebP.
const AHEAD = 12; // frames decoded on each side of the current one
const KEEP = 16; // bitmaps further away than this are freed
const PLAY = 1200; // ms: fastest the whole sequence may play, so a flick still shows it
const HOLD = 250; // ms an end frame stays on screen before scrolling may leave
const STALL = 2500; // ms: give up blocking if the end frame never gets drawn
const LEAD = 0.15; // screens of pinned scroll before the first frame starts moving
const TAIL = 0.35; // screens of pinned scroll after the last frame (absorbs momentum)
let cleanup = () => {};

// Where a scroll from `from` to `to` may actually end up. The section does not
// let go until the end frame in that direction has been drawn (motion.ts feeds
// wheel input through this; touch and keys are corrected in init below).
export let scrubClamp = (from: number, to: number) => to;

const init = () => {
  cleanup();
  const stage = document.querySelector<HTMLElement>('[data-scrub]');
  if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const pin = stage.parentElement!;
  const section = pin.parentElement!;
  const canvas = stage.querySelector('canvas')!;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const abort = new AbortController();
  const cache = new Map<number, ImageBitmap | null>(); // null: decoding
  let blobs: Blob[] = [];
  let bg = '';
  let pos = -1; // eased frame position
  let shown = -1;
  let shownAt = 0;
  let blocked = 0; // when the gate started blocking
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

  const bounds = () => {
    const top = scrollY + section.getBoundingClientRect().top;
    const end = top + section.offsetHeight - pin.offsetHeight;
    return { top, end, first: top + LEAD * pin.offsetHeight, last: end - TAIL * pin.offsetHeight };
  };

  const clamp = (from: number, to: number) => {
    if (!section.classList.contains('is-pinned') || to === from) return to;
    const b = bounds();
    const down = to > from;
    // Only while the section has not been left in this direction.
    if (down ? from > b.end + 1 || to <= b.last : from < b.top - 1 || to >= b.first) return to;
    const now = performance.now();
    if (shown === (down ? blobs.length - 1 : 0) && now - shownAt >= HOLD) return to;
    if (!blocked || now - blocked > STALL * 2) blocked = now;
    if (now - blocked > STALL) return to;
    return down ? Math.max(from, b.last) : Math.min(from, b.first);
  };

  const phase = (p: number) => (p < 0.3 ? 'intro' : p < 0.5 ? 'bubbles' : p < 0.88 ? 'steps' : 'end');

  // Pin only once frames really draw, so slow or failed loading leaves a normal
  // section (no empty scroll). Skip when the following section is already on
  // screen (growing would shift it) or the text does not fit one screen.
  const setPinned = () => {
    if (section.classList.contains('is-pinned') || section.getBoundingClientRect().bottom <= innerHeight) return;
    section.classList.add('is-pinned');
    const content = pin.querySelector<HTMLElement>('.scrub-content')!;
    if ([...content.children].some((c) => c.scrollHeight > content.clientHeight + 1)) return section.classList.remove('is-pinned');
    import('gsap/ScrollTrigger').then((m) => m.ScrollTrigger.refresh());
  };

  const tick = (now: number) => {
    raf = visible ? requestAnimationFrame(tick) : 0;
    const pinned = section.classList.contains('is-pinned');
    const b = bounds();
    const from = pinned ? b.first : b.top;
    const range = (pinned ? b.last : b.end) - from;
    const end = blobs.length - 1;
    const target = Math.min(1, Math.max(0, (scrollY - from) / range)) * end;
    const k = 1 - Math.exp(-Math.min(now - last, 100) / 60); // ~60ms easing, frame-rate independent
    const max = (Math.min(now - last, 100) * end) / PLAY;
    last = now;
    // Entering the section starts from the end the visitor came in by.
    if (pos < 0) pos = !pinned ? target : scrollY <= b.last - 1 && scrollY < b.top + pin.offsetHeight ? Math.min(target, 0) : scrollY >= b.end - 1 ? end : target;
    pos = Math.abs(target - pos) < 0.5 ? target : pos + Math.max(-max, Math.min(max, (target - pos) * k));
    section.dataset.phase = phase(pos / end);
    const i = Math.round(pos);
    for (let d = 0; d <= AHEAD; d++) { decode(i + d); decode(i - d); }
    for (const [j, b] of cache) if (Math.abs(j - i) > KEEP) { b?.close(); cache.delete(j); }
    const bitmap = cache.get(i);
    if (!bitmap) return;
    if (shown === i) return setPinned();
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
    shownAt = performance.now();
    blocked = 0;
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
  const view = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (!visible) { cancelAnimationFrame(raf); raf = 0; shown = -1; } // a drawn end frame only counts while on screen
    run();
  });
  view.observe(section);

  // Touch momentum and keyboard scrolling cannot be filtered at the source:
  // put the page back. Scrollbar drags, links, Home/End are never touched.
  let input = '';
  let prev = scrollY;
  let release = 0;
  const root = document.documentElement;
  const unlock = () => { clearTimeout(release); root.style.overflow = ''; };
  const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void) =>
    addEventListener(type, fn, { passive: true, capture: true, signal: abort.signal });
  on('touchstart', () => { input = 'touch'; });
  on('pointerdown', (e) => { if (e.pointerType === 'mouse') input = ''; });
  on('click', () => { input = ''; });
  on('wheel', () => { input = ''; });
  on('keydown', (e) => {
    input = /^( |PageUp|PageDown|ArrowUp|ArrowDown)$/.test(e.key) && !(e.target as Element).closest('input, textarea, select, button, dialog') ? 'key' : '';
  });
  on('scroll', () => {
    const to = input ? clamp(prev, scrollY) : scrollY;
    if (to !== scrollY) {
      if (input === 'touch') { // overflow: hidden is what stops native momentum
        unlock();
        root.style.overflow = 'hidden';
        release = window.setTimeout(unlock, HOLD);
      }
      scrollTo({ top: to, behavior: 'instant' });
    }
    prev = to;
  });
  scrubClamp = clamp;
  cleanup = () => {
    scrubClamp = (_, to) => to;
    unlock();
    section.classList.remove('is-pinned');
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
