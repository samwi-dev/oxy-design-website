// Name + email are confirmed with a button before the rest of the form shows
// (CSS, [data-locked]). Client side only: nothing is sent. Editing a confirmed
// field drops its check; the form must be confirmed again before sending.

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function initGate(
  form: HTMLFormElement,
  msgs: Record<string, string>,
  setError: (field: Element, msg: string) => void,
  onReveal: () => void,
) {
  const fields = [form.elements.namedItem('name') as HTMLInputElement, form.elements.namedItem('email') as HTMLInputElement];
  const button = form.querySelector<HTMLButtonElement>('[data-confirm]')!;
  const note = form.querySelector<HTMLElement>('[data-confirm-error]')!;
  const confirmed = new Map<HTMLInputElement, string>(); // field -> value at confirm
  const isOk = (el: HTMLInputElement) => confirmed.get(el) === el.value;
  const all = () => fields.every(isOk);
  const problem = (el: HTMLInputElement) =>
    !el.value.trim() ? msgs.required : el.name === 'email' && !EMAIL_RE.test(el.value.trim()) ? msgs.email : '';

  const paint = () => {
    for (const el of fields) el.closest('.fld')!.querySelector<HTMLElement>('[data-ok]')!.toggleAttribute('hidden', !isOk(el));
    button.textContent = all() ? msgs.confirmed : msgs.confirm;
    button.setAttribute('aria-disabled', String(all()));
  };

  function confirm(silent = false) {
    const bad = fields.filter((el) => problem(el));
    if (!silent) for (const el of fields) setError(el, problem(el));
    if (bad.length) return false;
    for (const el of fields) { confirmed.set(el, el.value); setError(el, ''); }
    note.textContent = '';
    paint();
    if (form.hasAttribute('data-locked')) {
      form.removeAttribute('data-locked');
      form.setAttribute('data-revealed', '');
      onReveal();
    }
    return true;
  }

  button.hidden = false; // without JavaScript there is no button and nothing is hidden
  button.addEventListener('click', () => { if (!all()) confirm(); });
  for (const el of fields) {
    el.addEventListener('input', () => {
      if (confirmed.has(el) && !isOk(el)) { confirmed.delete(el); paint(); }
    });
    el.addEventListener('keydown', (e) => {
      // Enter that only picks an IME candidate (Chinese input) is left alone.
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      confirm();
    });
  }
  form.addEventListener('inquiry:signed-in', () => confirm(true));
  paint();

  return {
    confirmed: all,
    /** Send was tried without a confirmation: show what is missing. */
    prompt() {
      if (fields.some((el) => problem(el))) {
        for (const el of fields) setError(el, problem(el));
        fields.find((el) => problem(el))!.focus();
      } else {
        note.textContent = msgs.confirmFirst;
        button.focus();
      }
      paint();
    },
  };
}
