// Two separate screens that share one keypad:
//   Sale       - type the amount, then ONE tap on Cash or UPI saves it.
//   Calculator - only calculates. Nothing is saved unless the owner sends the answer to Sale.
// Nothing scrolls and the phone keyboard never opens, so the buttons are never covered.
import { html, $, page, ask, toast, guard, go } from '../ui.js';
import * as store from '../store.js';
import { fmt, plain, calc, MAX_PAISE } from '../money.js';
import { dayKey } from '../time.js';

const SALE_KEYS = ['7', '8', '9', '⌫', '4', '5', '6', 'C', '1', '2', '3', '00', '.', '0'];
const CALC_KEYS = ['C', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '.', '0', '00', '='];
const OPS = '÷×−+';
const NAMES = { C: 'Sab mitayein', '⌫': 'Ek mitayein', '÷': 'Bhaag', '×': 'Guna', '−': 'Ghatayein', '+': 'Jodein', '=': 'Jawab' };
const keypad = (keys, extra) => html`<div class="keys">${keys.map((k) => html`<button type="button" class="${OPS.includes(k) ? 'op' : k === '=' ? 'eq' : k === 'C' || k === '⌫' ? 'fn' : ''}" data-k="${k}" aria-label="${NAMES[k] || k}">${k}</button>`)}${extra}</div>`;

export const render = () => page('Sale / Bikri', html`<div class="quick">
  <div class="qlast" id="last" role="status"><span>Amount likhein, phir CASH ya UPI dabayein</span></div>
  <div class="qshow"><output id="total">₹0</output></div>
  ${keypad(SALE_KEYS, html`<button type="button" class="more" id="more">Udhaar / Split</button>`)}
  <div class="qsave"><button type="button" class="btn green" data-pay="cash">CASH</button><button type="button" class="btn upi" data-pay="upi">UPI</button></div>
</div>`, { backTo: '#/home', action: html`<a class="pill" href="#/calc">Calculator</a>` });
export const renderCalc = () => page('Calculator', html`<div class="quick">
  <div class="qshow"><small id="expr"></small><output id="total">₹0</output></div>
  ${keypad(CALC_KEYS, '')}
  <button type="button" class="btn wide" id="use">Is amount ki sale likhein</button>
</div>`, { backTo: '#/home', action: html`<span></span>` });


/** Keypad behaviour for both screens. Returns {get, set} for the typed text. */
function pad(root, start = '') {
  let expr = start, answered = false;
  const show = () => {
    if ($('#expr', root)) $('#expr', root).textContent = /[÷×−+]/.test(expr) ? expr : '';
    const v = calc(expr);
    $('#total', root).textContent = v === null ? '–' : fmt(v);
  };
  const press = (k) => {
    if (k === '=') { const v = calc(expr); if (v !== null && v >= 0) { expr = v ? plain(v) : ''; answered = true; show(); } return; }
    if (answered && /[\d.]/.test(k)) expr = ''; // a new number after = starts a new sum
    answered = false;
    if (k === 'C') expr = '';
    else if (k === '⌫') expr = expr.slice(0, -1);
    else if (OPS.includes(k)) { if (expr) expr = expr.replace(/[÷×−+]$/, '') + k; }
    else {
      const next = expr + (k === '.' && !/\d$/.test(expr) ? '0.' : k);
      // up to 3 decimals, so 0.250 (kg) × 60 works
      if (next.length <= 40 && /^\d{1,9}(\.\d{0,3})?$/.test(next.split(/[÷×−+]/).at(-1))) expr = next;
    }
    show();
  };
  $('.keys', root).onclick = (e) => { const k = e.target.closest('[data-k]'); if (k) press(k.dataset.k); };
  show();
  return { get: () => expr, set: (v) => { expr = v; show(); } };
}
const okAmount = (v) => v > 0 && v <= MAX_PAISE;

export function mountCalc(root) {
  $('#toast').className = ''; // an old message would cover the display
  const p = pad(root);
  $('#use', root).onclick = () => { const v = calc(p.get()); if (okAmount(v)) go('#/quick/' + plain(v)); else toast('Pehle hisaab karein.', 'bad'); };
}
export function mount(root, preset) {
  const p = pad(root, /^\d{1,9}(\.\d\d?)?$/.test(preset || '') ? preset : '');
  let savedAt = 0;
  const amount = () => {
    const v = calc(p.get());
    if (!okAmount(v)) throw new store.UserError('Pehle sahi amount likhein.');
    return v;
  };
  $('#more', root).onclick = () => { const v = calc(p.get()); go('#/add/sale' + (v > 0 ? '//' + plain(v) : '')); };

  $('.qsave', root).onclick = (e) => {
    const how = e.target.closest('[data-pay]')?.dataset.pay;
    if (!p.get() && Date.now() - savedAt < 1000) return; // second half of a double tap
    if (how) guard(null, async () => {
      const v = amount(), typed = p.get();
      p.set(''); savedAt = Date.now();            // cleared at once: a double tap cannot save twice
      try {
        if (store.ledger().day(dayKey()).closed && !await ask({
          title: 'Aaj ka galla band ho chuka hai', body: html`<p>${fmt(v)} ki sale se aaj ka hisaab badal jayega.</p>`,
          buttons: [{ label: 'Wapas', value: false }, { label: 'Phir bhi save karein', value: true, kind: 'primary' }],
        })) { p.set(typed); return; }
        const id = store.newId();
        await store.saveTxn({ id, type: 'sale', amount: v, cash: how === 'cash' ? v : 0, upi: how === 'upi' ? v : 0, credit: 0, at: Date.now(), note: '' });
        const last = $('#last', root);
        $('#toast').className = '';
        last.className = 'qlast ok';
        last.innerHTML = html`<b>✓ ${fmt(v)} ${how === 'cash' ? 'Cash' : 'UPI'} save hua</b><button type="button">Undo</button>`;
        $('button', last).onclick = (ev) => guard(ev.target, async () => {
          await store.deleteTxn(id);
          last.className = 'qlast'; last.innerHTML = html`<span>${fmt(v)} ki entry hata di</span>`;
        });
      } catch (err) { if (!p.get()) p.set(typed); throw err; }
    });
  };
}
