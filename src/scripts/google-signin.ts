// Optional "Sign in with Google" on the inquiry form (Google Identity Services,
// ID-token flow). The Google script loads only when a form is reached/opened and
// only when a client ID is configured (the form then carries data-google).
// The token stays in memory; the Worker verifies it (worker/google.ts).
// https://developers.google.com/identity/gsi/web/reference/js-reference

type GsiId = {
  initialize: (o: object) => void;
  renderButton: (el: HTMLElement, o: object) => void;
  disableAutoSelect: () => void;
};
declare global {
  interface Window { google?: { accounts: { id: GsiId } } }
}

let loading: Promise<GsiId> | null = null;
let active: ((credential: string) => void) | null = null; // the form on this page

function load(clientId: string, lang: string) {
  loading ??= new Promise<GsiId>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://accounts.google.com/gsi/client?hl=${lang === 'zh' ? 'zh-TW' : 'en'}`;
    s.async = true;
    s.onload = () => {
      const id = window.google!.accounts.id;
      id.initialize({ client_id: clientId, callback: (r: { credential: string }) => active?.(r.credential), use_fedcm_for_button: true });
      resolve(id);
    };
    s.onerror = () => { loading = null; s.remove(); reject(new Error('gsi')); };
    document.head.appendChild(s);
  });
  return loading;
}

// Display only (name prefill): the signature is checked on the server.
function claimsOf(token: string): { email?: string; name?: string } {
  try {
    const raw = atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
  } catch {
    return {};
  }
}

const state = new WeakMap<HTMLFormElement, { credential: string }>();
export const googleCredential = (form: HTMLFormElement) => state.get(form)?.credential ?? '';

/** Back to a typed email. `keep` leaves the address in the (now editable) field. */
export function googleSignOut(form: HTMLFormElement, keep = false) {
  if (!state.delete(form)) return;
  const email = form.elements.namedItem('email') as HTMLInputElement;
  email.readOnly = false;
  if (!keep) {
    email.value = '';
    email.dispatchEvent(new Event('input', { bubbles: true })); // drops its check
  }
  form.querySelector<HTMLElement>('[data-gsi-button]')!.hidden = false;
  form.querySelector<HTMLElement>('[data-gsi-signed]')!.hidden = true;
  window.google?.accounts.id.disableAutoSelect();
}

function signedIn(form: HTMLFormElement, credential: string) {
  const claims = claimsOf(credential);
  if (!claims.email) return;
  state.set(form, { credential });
  const email = form.elements.namedItem('email') as HTMLInputElement;
  const name = form.elements.namedItem('name') as HTMLInputElement;
  email.value = claims.email;
  email.readOnly = true;
  if (!name.value.trim() && claims.name) name.value = claims.name.slice(0, name.maxLength);
  for (const el of [email, name]) {
    if (!el.value) continue;
    const wrap = el.closest('.fld')!;
    wrap.classList.remove('invalid');
    wrap.querySelector('.err')?.remove();
  }
  // Signing in counts as confirming, when both fields are filled.
  form.dispatchEvent(new Event('inquiry:signed-in'));
  form.querySelector<HTMLElement>('[data-gsi-button]')!.hidden = true;
  form.querySelector<HTMLElement>('[data-gsi-signed]')!.hidden = false;
  form.querySelector<HTMLButtonElement>('[data-gsi-manual]')!.focus();
}

export async function renderGoogle(form: HTMLFormElement) {
  const clientId = form.dataset.google;
  const box = form.querySelector<HTMLElement>('[data-gsi]');
  if (!clientId || !box || box.dataset.rendered) return;
  box.dataset.rendered = '1';
  const lang = form.dataset.lang!;
  let id: GsiId;
  try {
    id = await load(clientId, lang);
  } catch {
    delete box.dataset.rendered; // blocked or offline: typing still works
    box.hidden = true;
    return;
  }
  active = (credential) => signedIn(form, credential);
  box.hidden = false;
  const slot = box.querySelector<HTMLElement>('[data-gsi-button]')!;
  id.renderButton(slot, {
    type: 'standard', theme: 'outline', size: 'large', text: 'continue_with',
    width: Math.min(400, slot.clientWidth || 320), locale: lang === 'zh' ? 'zh_TW' : 'en',
  });
  box.querySelector('[data-gsi-manual]')!.addEventListener('click', () => {
    googleSignOut(form);
    (form.elements.namedItem('email') as HTMLInputElement).focus();
  });
}
