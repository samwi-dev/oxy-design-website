// Client behaviour: Taipei clock, mobile menu, inquiry modal + form, motion loader.
// Pages swap via Astro's ClientRouter, so this module runs once: document-level
// listeners are delegated, and per-page setup runs on every astro:page-load.

// ---- Taipei studio time --------------------------------------------------
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false });
const tick = () => document.querySelectorAll<HTMLTimeElement>('[data-taipei]').forEach((el) => (el.textContent = fmt.format(new Date())));
setInterval(tick, 15_000);

// ---- Mobile menu ---------------------------------------------------------
const menuBtn = () => document.querySelector<HTMLButtonElement>('[data-menu]');
const sheet = () => document.getElementById('menu-sheet');
document.addEventListener('click', (e) => {
  const btn = (e.target as Element).closest<HTMLButtonElement>('[data-menu]');
  if (!btn) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', String(open));
  sheet()?.toggleAttribute('data-open', open);
});

// ---- Turnstile (explicit render, loaded on first need) --------------------
declare global {
  interface Window { turnstile?: { render: (el: HTMLElement, o: object) => string; reset: (id?: string) => void }; __tsReady?: () => void }
}
let tsLoading: Promise<void> | null = null;
function loadTurnstile() {
  tsLoading ??= new Promise((resolve) => {
    window.__tsReady = () => resolve();
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__tsReady';
    s.async = true;
    document.head.appendChild(s);
  });
  return tsLoading;
}
async function renderTurnstile(form: HTMLFormElement) {
  const slot = form.querySelector<HTMLElement>('[data-turnstile]');
  if (!slot || slot.dataset.rendered) return;
  slot.dataset.rendered = '1';
  await loadTurnstile();
  slot.dataset.widget = window.turnstile!.render(slot, {
    sitekey: form.dataset.sitekey,
    theme: 'dark',
    language: form.dataset.lang === 'zh' ? 'zh-tw' : 'en',
    callback: (token: string) => (slot.dataset.token = token),
    'expired-callback': () => delete slot.dataset.token,
  });
}

// ---- Inquiry form --------------------------------------------------------
function setError(field: Element | null, msg: string) {
  if (!field) return;
  const wrap = field.closest('.fld');
  wrap?.classList.toggle('invalid', !!msg);
  wrap?.querySelector('.err')?.remove();
  if (msg && wrap) {
    const e = document.createElement('span');
    e.className = 'err';
    e.textContent = msg;
    wrap.appendChild(e);
  }
}

function initForm(form: HTMLFormElement) {
  const msgs = JSON.parse(form.dataset.msgs!);
  const submit = form.querySelector<HTMLButtonElement>('[data-submit]')!;
  const label = submit.querySelector('[data-label]')!;
  const formError = form.querySelector<HTMLElement>('[data-form-error]')!;
  const slot = form.querySelector<HTMLElement>('[data-turnstile]')!;
  if (!form.closest('[data-modal]')) renderTurnstile(form);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    let ok = true;
    for (const k of ['name', 'email', 'message']) {
      const el = form.elements.namedItem(k);
      const bad = !String(data[k] ?? '').trim();
      setError(el as Element, bad ? msgs.required : '');
      if (bad) ok = false;
    }
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      setError(form.elements.namedItem('email') as Element, msgs.email);
      ok = false;
    }
    formError.hidden = true;
    if (!slot.dataset.token) { formError.textContent = msgs.turnstile; formError.hidden = false; ok = false; }
    if (!ok) return;

    const original = label.textContent;
    submit.disabled = true;
    label.textContent = msgs.sending;
    try {
      const res = await fetch('/api/inquiry', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...data, lang: form.dataset.lang, page: location.pathname, 'cf-turnstile-response': slot.dataset.token }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        for (const [k, v] of Object.entries(json.errors ?? {})) setError(form.elements.namedItem(k) as Element, String(v));
        throw new Error(json.error || res.statusText);
      }
      form.querySelector<HTMLElement>('[data-fields]')!.hidden = true;
      submit.hidden = true;
      const sent = form.querySelector<HTMLElement>('[data-sent]')!;
      sent.hidden = false;
      sent.focus();
    } catch {
      formError.textContent = msgs.generic;
      formError.hidden = false;
      if (slot.dataset.widget) { window.turnstile?.reset(slot.dataset.widget); delete slot.dataset.token; }
    } finally {
      submit.disabled = false;
      label.textContent = original;
    }
  });
}

// ---- Inquiry modal: #inquiry, ESC / × close, focus trap -------------------
const getModal = () => document.querySelector<HTMLElement>('[data-modal]');
let lastFocus: HTMLElement | null = null;
function openModal(push = true) {
  const modal = getModal();
  if (!modal || modal.hasAttribute('data-open')) return;
  lastFocus = document.activeElement as HTMLElement;
  modal.setAttribute('data-open', '');
  if (push && location.hash !== '#inquiry') history.pushState(null, '', '#inquiry');
  renderTurnstile(modal.querySelector('form')!);
  modal.querySelector<HTMLElement>('input, textarea')?.focus();
  sheet()?.removeAttribute('data-open');
  menuBtn()?.setAttribute('aria-expanded', 'false');
}
function closeModal(pop = true) {
  const modal = getModal();
  if (!modal?.hasAttribute('data-open')) return;
  modal.removeAttribute('data-open');
  if (pop && location.hash === '#inquiry') history.replaceState(null, '', location.pathname + location.search);
  lastFocus?.focus();
}
// Capture phase: runs before ClientRouter's link handler, which skips prevented clicks.
document.addEventListener('click', (e) => {
  if (!getModal()) return;
  const a = (e.target as Element).closest('[data-inquiry]');
  if (a) { e.preventDefault(); openModal(); }
  if ((e.target as Element).closest('[data-close]')) closeModal();
}, true);
document.addEventListener('keydown', (e) => {
  const modal = getModal();
  if (!modal?.hasAttribute('data-open')) return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') {
      const f = [...modal.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, textarea, iframe')].filter((el) => el.offsetParent);
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
window.addEventListener('hashchange', () => (location.hash === '#inquiry' ? openModal(false) : closeModal(false)));

// ---- Work index filters (category AND service tag, client-side) -----------
function initWorkIndex() {
  const root = document.querySelector<HTMLElement>('[data-work]');
  if (!root) return;
  const press = (group: Element, btn: Element) => group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  const state = { cat: 'all', svc: 'all' };
  const apply = () => {
    root.querySelectorAll<HTMLElement>('[data-cat]').forEach((el) => {
      el.hidden = (state.cat !== 'all' && el.dataset.cat !== state.cat) || (state.svc !== 'all' && !el.dataset.svcs!.split(' ').includes(state.svc));
    });
    // Brand headings show only under "All"; a brand with nothing left is hidden.
    root.dataset.catFilter = state.cat;
    root.querySelectorAll<HTMLElement>('[data-brand-group]').forEach((g) => {
      const n = g.querySelectorAll('.archive-row:not([hidden])').length;
      g.hidden = !n;
      g.querySelector('[data-brand-count]')!.textContent = String(n).padStart(2, '0');
    });
  };
  document.querySelector('[data-filters]')!.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-filter]');
    if (!btn) return;
    press(btn.parentElement!, btn);
    state.cat = btn.dataset.filter!;
    apply();
  });
  document.querySelector('[data-svc-filters]')!.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-svc]');
    if (!btn) return;
    press(btn.parentElement!, btn);
    state.svc = btn.dataset.svc!;
    apply();
  });
  document.querySelector('[data-views]')!.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-set-view]');
    if (!btn) return;
    press(btn.parentElement!, btn);
    root.dataset.view = btn.dataset.setView;
  });
}

// ---- Per page (initial load + every ClientRouter navigation) -------------
// GSAP + Lenis and <model-viewer> are separate chunks, imported only on pages
// that use them. Motion is torn down before each swap and rebuilt after it.
let motionCleanup: (() => void) | null = null;
let revealObs: IntersectionObserver | null = null;

// Homepage fade-ups: [data-reveal] gets .in once it enters the viewport.
function initReveal() {
  const els = document.querySelectorAll<HTMLElement>('[data-reveal]');
  if (!els.length || reduced() || !('IntersectionObserver' in window)) return;
  revealObs = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    revealObs?.unobserve(e.target);
  }), { rootMargin: '0px 0px -10% 0px' });
  els.forEach((el) => revealObs!.observe(el));
  document.documentElement.classList.add('reveal-ready');
}

// Magnetic CTA (desktop pointer only): the button leans a few px toward the cursor.
function initMagnetic() {
  if (reduced() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width - 0.5) * 12}px`);
      el.style.setProperty('--my', `${((e.clientY - r.top) / r.height - 0.5) * 8}px`);
    });
    el.addEventListener('pointerleave', () => { el.style.removeProperty('--mx'); el.style.removeProperty('--my'); });
  });
}
let gen = 0;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

document.addEventListener('astro:page-load', () => {
  const g = ++gen;
  tick();
  document.querySelectorAll<HTMLFormElement>('[data-inquiry-form]').forEach(initForm);
  if (location.hash === '#inquiry') openModal(false);
  initWorkIndex();
  initReveal();
  initMagnetic();

  if (document.querySelector('[data-split], [data-pin], [data-panel]')) {
    import('./motion').then((m) => { if (g === gen) motionCleanup = m.init(); });
  }
  const models = document.querySelectorAll('model-viewer');
  if (models.length) {
    if (!reduced()) models.forEach((el) => el.setAttribute('auto-rotate', ''));
    import('@google/model-viewer');
  }
});
document.addEventListener('astro:before-swap', () => {
  gen++;
  motionCleanup?.();
  motionCleanup = null;
  revealObs?.disconnect();
  revealObs = null;
});

export {};
