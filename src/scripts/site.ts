// Client behaviour: Taipei clock, mobile menu, inquiry modal + form.

// ---- Taipei studio time --------------------------------------------------
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false });
const tick = () => document.querySelectorAll<HTMLTimeElement>('[data-taipei]').forEach((el) => (el.textContent = fmt.format(new Date())));
tick();
setInterval(tick, 15_000);

// ---- Mobile menu ---------------------------------------------------------
const menuBtn = document.querySelector<HTMLButtonElement>('[data-menu]');
const sheet = document.getElementById('menu-sheet');
menuBtn?.addEventListener('click', () => {
  const open = menuBtn.getAttribute('aria-expanded') !== 'true';
  menuBtn.setAttribute('aria-expanded', String(open));
  sheet?.toggleAttribute('data-open', open);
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

document.querySelectorAll<HTMLFormElement>('[data-inquiry-form]').forEach((form) => {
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
});

// ---- Inquiry modal: #inquiry, ESC / × close, focus trap -------------------
const modal = document.querySelector<HTMLElement>('[data-modal]');
let lastFocus: HTMLElement | null = null;
function openModal(push = true) {
  if (!modal || modal.hasAttribute('data-open')) return;
  lastFocus = document.activeElement as HTMLElement;
  modal.setAttribute('data-open', '');
  if (push && location.hash !== '#inquiry') history.pushState(null, '', '#inquiry');
  renderTurnstile(modal.querySelector('form')!);
  modal.querySelector<HTMLElement>('input, textarea')?.focus();
  sheet?.removeAttribute('data-open');
  menuBtn?.setAttribute('aria-expanded', 'false');
}
function closeModal(pop = true) {
  if (!modal?.hasAttribute('data-open')) return;
  modal.removeAttribute('data-open');
  if (pop && location.hash === '#inquiry') history.replaceState(null, '', location.pathname + location.search);
  lastFocus?.focus();
}
if (modal) {
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('[data-inquiry]');
    if (a) { e.preventDefault(); openModal(); }
    if ((e.target as Element).closest('[data-close]')) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (!modal.hasAttribute('data-open')) return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') {
      const f = [...modal.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, textarea, iframe')].filter((el) => el.offsetParent);
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  window.addEventListener('hashchange', () => (location.hash === '#inquiry' ? openModal(false) : closeModal(false)));
  if (location.hash === '#inquiry') openModal(false);
}

export {};
