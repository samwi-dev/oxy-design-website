// Layer 2 motion: GSAP (ScrollTrigger + SplitText) driven by Lenis smooth scroll.
// Loaded on demand by site.ts only on pages that carry [data-split] / [data-pin] /
// [data-index] hooks. init() runs on every astro:page-load and returns a cleanup
// that site.ts calls on astro:before-swap, so ClientRouter navigations re-init cleanly.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { scrubClamp } from './scrub';

gsap.registerPlugin(ScrollTrigger, SplitText);

export function init(): () => void {
  const mm = gsap.matchMedia();
  let lenis: Lenis | null = null;
  const raf = (time: number) => lenis?.raf(time * 1000);

  mm.add(
    { motion: '(prefers-reduced-motion: no-preference)', reduce: '(prefers-reduced-motion: reduce)', wide: '(min-width: 801px)' },
    (ctx) => {
      const { motion, wide } = ctx.conditions!;

      // Reduced motion: no smooth scroll, no movement, headlines only fade.
      if (!motion) {
        gsap.from('[data-split]', { opacity: 0, duration: 0.6, ease: 'none' });
        return;
      }

      lenis = new Lenis({
        lerp: 0.12,
        anchors: true, // the modal opts out with data-lenis-prevent
        // The home bubble section holds wheel input until its last frame is drawn.
        virtualScroll: (d) => {
          const { event } = d;
          if (event.type !== 'wheel' || (event as WheelEvent).ctrlKey || (event.target as Element).closest('[data-lenis-prevent], dialog')) return true;
          const from = lenis!.targetScroll;
          const to = scrubClamp(from, from + d.deltaY);
          if (to === from + d.deltaY) return true;
          d.deltaY = to - from;
          if (d.deltaY) return true;
          event.preventDefault();
          return false;
        },
      });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);

      // Headline reveal: lines masked, words rise in.
      document.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
        SplitText.create(el, {
          type: 'lines,words',
          mask: 'lines',
          autoSplit: true, // re-split after the web font loads / on resize
          onSplit: (self) => gsap.from(self.words, { yPercent: 110, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.05 }),
        });
      });

      // Numbered scroll: highlight the index row of the work panel in view.
      const rows = [...document.querySelectorAll<HTMLElement>('[data-index] li')];
      document.querySelectorAll<HTMLElement>('[data-panel]').forEach((cap, i) => {
        const panel = cap.closest<HTMLElement>('.case-strip, .frame-full') ?? cap;
        ScrollTrigger.create({
          trigger: panel,
          start: 'top 55%',
          end: 'bottom 55%',
          onToggle: (st) => rows[i]?.classList.toggle('is-active', st.isActive),
        });
      });

      // Section pinning (desktop): hold the process row and step 01 -> 03.
      const pin = document.querySelector<HTMLElement>('[data-pin]');
      if (wide && pin) {
        const steps = [...pin.children] as HTMLElement[];
        const counter = document.querySelector<HTMLElement>('[data-count]');
        const set = (n: number) => {
          steps.forEach((s, i) => s.classList.toggle('is-dim', i !== n));
          if (counter) counter.textContent = `${String(n + 1).padStart(2, '0')} / ${String(steps.length).padStart(2, '0')}`;
        };
        set(0);
        ScrollTrigger.create({
          trigger: pin,
          start: 'center center',
          end: () => `+=${window.innerHeight * 0.5 * steps.length}`,
          pin: true,
          snap: steps.length > 1 ? 1 / (steps.length - 1) : undefined,
          onUpdate: (st) => set(Math.min(steps.length - 1, Math.floor(st.progress * steps.length))),
          onLeave: () => steps.forEach((s) => s.classList.remove('is-dim')),
          onEnterBack: () => set(steps.length - 1),
          onLeaveBack: () => set(0),
        });
      }

      return () => {
        gsap.ticker.remove(raf);
        lenis?.destroy();
        lenis = null;
      };
    },
  );

  return () => mm.revert(); // kills ScrollTriggers, reverts SplitText + pin spacers, destroys Lenis
}
