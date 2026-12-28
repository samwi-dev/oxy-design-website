// Client behaviour: Taipei clock, mobile menu, inquiry modal + form, motion loader.
// Pages swap via Astro's ClientRouter, so this module runs once: document-level
// listeners are delegated, and per-page setup runs on every astro:page-load.
import { googleCredential, googleSignOut, renderGoogle } from './google-signin';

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
  // Not while the slot is hidden: the reveal calls this again.
  if (!slot || slot.dataset.rendered || form.hasAttribute('data-locked')) return;
  slot.dataset.rendered = '1';
  await loadTurnstile();
  slot.dataset.widget = window.turnstile!.render(slot, {
    sitekey: form.dataset.sitekey,
    theme: 'light',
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

// Company, message, files, Turnstile and Send stay hidden (CSS, [data-locked])
// until name + a valid email are in; once shown they stay shown.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function initGate(form: HTMLFormElement) {
  const name = form.elements.namedItem('name') as HTMLInputElement;
  const email = form.elements.namedItem('email') as HTMLInputElement;
  const check = () => {
    if (!form.hasAttribute('data-locked') || !name.value.trim() || !EMAIL_RE.test(email.value.trim())) return;
    form.removeAttribute('data-locked');
    form.setAttribute('data-revealed', '');
    setError(name, '');
    setError(email, '');
    // A modal form that is not open yet gets Turnstile from openModal.
    if (!form.closest('[data-modal]:not([data-open])')) renderTurnstile(form);
  };
  // input covers typing and paste; change and focusin catch autofill.
  for (const type of ['input', 'change', 'focusin']) form.addEventListener(type, check);
  check(); // values the browser restored
}

// ---- Inquiry attachments: drop zone, file picker, paste --------------------
type Upload = { maxFiles: number; maxFileBytes: number; maxTotalBytes: number; exts: string[] };
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const isTextField = (el: EventTarget | null) =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['radio', 'checkbox', 'file', 'button', 'submit'].includes(el.type));

function initFiles(form: HTMLFormElement, msgs: Record<string, string>) {
  const cfg: Upload = JSON.parse(form.dataset.upload!);
  const drop = form.querySelector<HTMLElement>('[data-drop]')!;
  const input = form.querySelector<HTMLInputElement>('[data-file-input]')!;
  const list = form.querySelector<HTMLElement>('[data-file-list]')!;
  const error = form.querySelector<HTMLElement>('[data-file-error]')!;
  const files: File[] = [];

  const render = () => {
    list.replaceChildren(...files.map((f, i) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = f.name;
      const size = document.createElement('span');
      size.className = 'size';
      size.textContent = fmtSize(f.size);
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'x';
      x.textContent = '×';
      x.setAttribute('aria-label', `${msgs.remove} ${f.name}`);
      x.addEventListener('click', () => {
        files.splice(i, 1);
        render();
        error.textContent = '';
        (list.querySelectorAll<HTMLButtonElement>('.x')[Math.min(i, files.length - 1)] ?? form.querySelector<HTMLButtonElement>('[data-pick]'))!.focus();
      });
      li.append(name, size, x);
      return li;
    }));
  };

  const add = (incoming: File[]) => {
    const problems: string[] = [];
    for (let f of incoming) {
      // Pasted screenshots all arrive as "image.png": give each a unique name.
      if (/^image\.(png|jpe?g|webp)$/i.test(f.name) || !f.name) {
        const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        f = new File([f], `pasted-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${files.length + 1}.${ext}`, { type: f.type });
      }
      const ext = (f.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();
      const total = files.reduce((n, x) => n + x.size, 0) + f.size;
      const why = !cfg.exts.includes(ext) ? msgs.type
        : f.size > cfg.maxFileBytes ? msgs.too_large
        : files.length >= cfg.maxFiles ? msgs.too_many
        : total > cfg.maxTotalBytes ? msgs.total_too_large
        : '';
      if (why) problems.push(`${f.name}: ${why}`);
      else files.push(f);
    }
    render();
    error.textContent = problems.join(' · ') || (incoming.length ? `${msgs.added}: ${incoming.length}` : '');
    error.classList.toggle('ok', !problems.length);
  };

  form.querySelector('[data-pick]')!.addEventListener('click', () => input.click());
  input.addEventListener('change', () => { add([...(input.files ?? [])]); input.value = ''; });
  drop.addEventListener('keydown', (e) => { if (e.target === drop && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); input.click(); } });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); add([...(e.dataTransfer?.files ?? [])]); });

  // Ctrl/Cmd+V anywhere in the form. Text pasted into a text field stays a
  // normal paste (Excel/Word also put an image of the cells on the clipboard).
  form.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    if (isTextField(e.target) && cd.getData('text/plain')) return;
    let pasted = [...cd.files];
    if (!pasted.length) pasted = [...cd.items].filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter((f): f is File => !!f);
    if (!pasted.length) return;
    e.preventDefault();
    add(pasted);
  });

  return files;
}

function initForm(form: HTMLFormElement) {
  const msgs = JSON.parse(form.dataset.msgs!);
  const submit = form.querySelector<HTMLButtonElement>('[data-submit]')!;
  const label = submit.querySelector('[data-label]')!;
  const formError = form.querySelector<HTMLElement>('[data-form-error]')!;
  const slot = form.querySelector<HTMLElement>('[data-turnstile]')!;
  if (!form.closest('[data-modal]')) { renderTurnstile(form); renderGoogle(form); }
  const files = initFiles(form, msgs);
  initGate(form);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    let ok = true;
    const locked = form.hasAttribute('data-locked');
    for (const k of locked ? ['name', 'email'] : ['name', 'email', 'message']) {
      const el = form.elements.namedItem(k);
      const bad = !String(data[k] ?? '').trim();
      setError(el as Element, bad ? msgs.required : '');
      if (bad) ok = false;
    }
    if (data.email && !EMAIL_RE.test(data.email.trim())) {
      setError(form.elements.namedItem('email') as Element, msgs.email);
      ok = false;
    }
    formError.hidden = true;
    if (locked) return;
    if (!slot.dataset.token) { formError.textContent = msgs.turnstile; formError.hidden = false; ok = false; }
    if (!ok) return;

    const original = label.textContent;
    submit.disabled = true;
    label.textContent = files.length ? msgs.uploading : msgs.sending;
    const fileError = form.querySelector<HTMLElement>('[data-file-error]')!;
    try {
      const fields = { ...data, lang: form.dataset.lang!, page: location.pathname, 'cf-turnstile-response': slot.dataset.token! };
      const credential = googleCredential(form);
      if (credential) Object.assign(fields, { google_credential: credential });
      let body: BodyInit = JSON.stringify(fields);
      if (files.length) {
        // Multipart only when there are files; text-only stays JSON.
        const fd = new FormData();
        for (const [k, v] of Object.entries(fields)) fd.append(k, v);
        for (const f of files) fd.append('files', f, f.name);
        body = fd;
      }
      const res = await fetch('/api/inquiry', {
        method: 'POST',
        headers: files.length ? {} : { 'content-type': 'application/json' },
        body,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        for (const [k, v] of Object.entries(json.errors ?? {})) {
          if (k === 'files') { fileError.classList.remove('ok'); fileError.textContent = msgs[String(v)] ?? String(v); }
          else setError(form.elements.namedItem(k) as Element, String(v));
        }
        throw new Error(json.error || res.statusText);
      }
      form.querySelector<HTMLElement>('[data-fields]')!.hidden = true;
      submit.hidden = true;
      const sent = form.querySelector<HTMLElement>('[data-sent]')!;
      sent.hidden = false;
      sent.focus();
      googleSignOut(form);
    } catch (e) {
      const code = (e as Error).message;
      // Rejected Google token: unlock the field (address kept) so it can be sent as typed.
      if (code === 'google_invalid' || code === 'google_unavailable') googleSignOut(form, true);
      formError.textContent = code.startsWith('google_') ? msgs.google : code === 'rate_limited' ? msgs.rate_limited : msgs.generic;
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
  renderGoogle(modal.querySelector('form')!);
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
// "All" + "All services" shows brand tiles; any filter shows the list.
function initWorkIndex() {
  const root = document.querySelector<HTMLElement>('[data-work]');
  if (!root) return;
  const press = (group: Element, btn: Element) => group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  const state = { cat: 'all', svc: 'all' };
  const apply = () => {
    root.querySelectorAll<HTMLElement>('[data-cat]').forEach((el) => {
      el.hidden = (state.cat !== 'all' && el.dataset.cat !== state.cat) || (state.svc !== 'all' && !el.dataset.svcs!.split(' ').includes(state.svc));
    });
    root.dataset.mode = state.cat === 'all' && state.svc === 'all' ? 'brands' : 'flat';
  };
  document.querySelector('[data-filters]')?.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-filter]');
    if (!btn) return;
    press(btn.parentElement!, btn);
    state.cat = btn.dataset.filter!;
    apply();
  });
  document.querySelector('[data-svc-filters]')?.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-svc]');
    if (!btn) return;
    press(btn.parentElement!, btn);
    state.svc = btn.dataset.svc!;
    apply();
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

// ---- Gallery videos (FrameVideo): load near the viewport, play in it -----
function initVideos() {
  // Hero: autoplays from markup; after a ClientRouter swap `muted` must be set
  // again. If the browser refuses (iOS low power mode), fall back to the still.
  document.querySelectorAll<HTMLVideoElement>('video[data-hero-video]').forEach((v) => {
    if (reduced()) return;
    v.muted = true;
    v.play().catch((e) => {
      if (e.name === 'NotAllowedError') v.remove();
    });
  });
  const size = matchMedia('(max-width: 800px)').matches ? 720 : 768;
  const still = reduced(); // reduced motion: poster + native controls, no autoplay
  const near = new IntersectionObserver((entries) => entries.forEach((e) => {
    const v = e.target as HTMLVideoElement;
    if (!e.isIntersecting) return;
    if (!v.childElementCount) {
      v.muted = true;
      v.autoplay = false; // playback is driven by the `seen` observer below
      // A video inside a button (home card) gets no controls: poster only when still.
      const inButton = !!v.closest('button');
      v.controls = still && !inButton;
      v.poster = (size === 720 && v.dataset.posterMobile) || v.dataset.poster!;
      if (still && inButton) return;
      for (const type of ['webm', 'mp4']) {
        const src = document.createElement('source');
        src.src = `${(size === 720 && v.dataset.videoMobile) || v.dataset.video}-${size}.${type}`;
        src.type = `video/${type}`;
        v.append(src);
      }
      v.load();
      // load() drops an earlier play(), so replay if `seen` already fired.
      if (!still && v.hasAttribute('data-seen')) v.play().catch(() => {});
    }
  }), { rootMargin: '50% 0px' });
  const seen = new IntersectionObserver((entries) => entries.forEach((e) => {
    const v = e.target as HTMLVideoElement;
    v.toggleAttribute('data-seen', e.isIntersecting);
    if (!e.isIntersecting) v.pause();
    else if (!still) v.play().catch(() => {}); // blocked (e.g. low power mode): the poster stays
  }));
  document.querySelectorAll('video[data-video]').forEach((v) => { near.observe(v); seen.observe(v); });
}

document.addEventListener('astro:page-load', () => {
  initVideos();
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
