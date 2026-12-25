// Scroll position -> video time for components/ScrubStage.astro.
const FPS = 24;
let cleanup = () => {};
const init = () => {
  cleanup();
  const stage = document.querySelector<HTMLElement>('[data-scrub]');
  if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const section = stage.parentElement!;
  const video = stage.querySelector('video')!;
  let frame = 0;

  // Seek to the frame for the current scroll position. One seek at a time:
  // 'seeked' calls back in, so fast scrolling always lands on the newest frame.
  const update = () => {
    frame = 0;
    if (video.readyState < 2 || video.seeking) return;
    const range = section.offsetHeight - stage.offsetHeight;
    const p = Math.min(1, Math.max(0, -section.getBoundingClientRect().top / range));
    const last = Math.round(video.duration * FPS) - 1;
    const t = (Math.round(p * last) + 0.5) / FPS;
    if (Math.abs(video.currentTime - t) > 0.5 / FPS) video.currentTime = t;
  };
  const queue = () => { frame ||= requestAnimationFrame(update); };

  video.addEventListener('seeked', () => { stage.classList.add('is-ready'); queue(); });
  video.addEventListener('loadeddata', () => {
    // iOS only paints seeked frames once the element has played.
    video.play().then(() => video.pause()).catch(() => {}).finally(() => {
      video.currentTime = 0.5 / FPS;
    });
  }, { once: true });

  const near = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    near.disconnect();
    const portrait = matchMedia('(max-aspect-ratio: 1/1)').matches;
    video.preload = 'auto';
    video.src = `${stage.dataset.scrub}-${portrait ? 'mobile' : 'desktop'}.mp4`;
    video.load();
  }, { rootMargin: '100% 0px' });
  near.observe(section);
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  cleanup = () => {
    near.disconnect();
    removeEventListener('scroll', queue);
    removeEventListener('resize', queue);
    cancelAnimationFrame(frame);
  };
};
document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', () => cleanup());
