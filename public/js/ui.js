// Small helpers shared by all screens.
import { fmt } from './money.js';

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (v) => (v == null || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(show).join('') : esc(v));
/** html`<b>${name}</b>`: every value is escaped, so a customer name can never become code. */
export const html = (parts, ...vals) => new Safe(parts.reduce((out, p, i) => out + show(vals[i - 1]) + p));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const go = (hash) => { location.hash = hash; };
export const back = (fallback = '#/home') => { if (history.state?.depth > 0) history.back(); else go(fallback); };

const PATHS = {
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  book: 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6', chart: 'M5 20V11M12 20V4M19 20v-6',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2',
  bag: 'M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0', truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', plus: 'M12 5v14M5 12h14', down: 'M12 4v14M6 12l6 6 6-6',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', calc: 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01', back: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', phone: 'M8 3h8v18H8zM11 18h2', cash: 'M3 6h18v12H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 12h.01M18 12h.01',
};
export const icon = (n) => new Safe(`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`);

/** Zero never gets a sign: "₹0", not "−₹0". */
export const signed = (sign, paise) => (paise ? sign : '') + fmt(paise);
/** Coloured amount: 'in' green with +, 'out' red with −, otherwise neutral. */
export const amt = (paise, dir) => html`<span class="amt ${dir || ''}">${signed({ in: '+', out: '−' }[dir] || '', paise)}</span>`;

export const page = (title, body, { backTo, action } = {}) => html`
  <header class="bar">
    ${backTo ? html`<button class="iconbtn" data-back="${backTo}" aria-label="Wapas">${icon('back')}</button>` : ''}
    <h1>${title}</h1>${action || html`<a class="pill" id="syncpill" href="#/settings"></a>`}
  </header><main>${body}</main>`;
export const empty = (title, text, link) => html`<div class="empty"><b>${title}</b><p>${text}</p>${link || ''}</div>`;

let toastTimer;
export function toast(message, kind = 'ok', action) {
  const t = $('#toast');
  t.className = `show ${kind}`;
  t.innerHTML = html`<span>${message}</span>${action ? html`<button>${action.label}</button>` : ''}`;
  if (action) $('button', t).onclick = () => { t.className = ''; action.run(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, action || kind === 'bad' ? 6000 : 3000);
}

/** buttons: [{label, value, kind}]. Back button / outside tap gives null. */
export function ask({ title, body = '', buttons, typeToConfirm }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.innerHTML = html`<form method="dialog"><h2>${title}</h2><div class="dbody">${body}</div>
      ${typeToConfirm ? html`<label class="field"><span>Pakka karne ke liye <b>${typeToConfirm}</b> likhein</span><input id="typed" autocomplete="off" autocapitalize="characters"></label>` : ''}
      <div class="dbtns">${buttons.map((b, i) => html`<button class="btn ${b.kind || ''}" value="${i}" ${typeToConfirm && b.kind === 'danger' ? 'disabled' : ''}>${b.label}</button>`)}</div></form>`;
    if (typeToConfirm) $('#typed', d).oninput = (e) => { $('.danger', d).disabled = e.target.value.trim().toUpperCase() !== typeToConfirm; };
    d.onclose = () => { d.remove(); resolve(d.returnValue === '' ? null : buttons[+d.returnValue].value); };
    d.oncancel = () => { d.returnValue = ''; };
    document.body.append(d);
    d.showModal();
  });
}
export const confirmDelete = (what, body = '') => ask({
  title: 'Delete karein?', body: html`<p><b>${what}</b></p>${body}<p>Balance aur reports apne aap theek ho jayenge.</p>`,
  buttons: [{ label: 'Nahi, rehne dein', value: false }, { label: 'Haan, delete', value: true, kind: 'danger' }],
});

/** Run an action once at a time, showing any problem in plain words. */
export async function guard(button, fn) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try { return await fn(); }
  catch (e) {
    const expected = e?.name === 'UserError';
    if (!expected) console.error(e);
    toast(expected ? e.message : `Kaam nahi hua: ${e?.message || e}`, 'bad');
  } finally { if (button) button.disabled = false; }
}
