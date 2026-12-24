// Rush-hour sale: calculator keypad, then ONE tap on Cash or UPI saves it.
// Nothing scrolls and the phone keyboard never opens, so the buttons are never covered.
import { html, $, page, ask, guard, go } from '../ui.js';
import * as store from '../store.js';
import { fmt, plain, calc, MAX_PAISE } from '../money.js';
import { dayKey } from '../time.js';

const KEYS = ['C', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '.', '0', '00'];
const OPS = '÷×−+';
const NAMES = { C: 'Sab mitayein', '⌫': 'Ek mitayein', '÷': 'Bhaag', '×': 'Guna', '−': 'Ghatayein', '+': 'Jodein' };

export const render = () => page('Sale / Bikri', html`<div class="quick">
  <div class="qlast" id="last" role="status"><span>Amount likhein, phir CASH ya UPI dabayein</span></div>
  <div class="qshow"><small id="expr"></small><output id="total">₹0</output></div>
  <div class="keys">${KEYS.map((k) => html`<button type="button" class="${OPS.includes(k) ? 'op' : k === 'C' || k === '⌫' ? 'fn' : ''}" data-k="${k}" aria-label="${NAMES[k] || k}">${k}</button>`)}<button type="button" class="more" id="more">Udhaar / Split</button></div>
  <div class="qsave"><button type="button" class="btn green" data-pay="cash">CASH</button><button type="button" class="btn upi" data-pay="upi">UPI</button></div>
</div>`, { backTo: '#/home' });

export function mount(root) {
  let expr = '', savedAt = 0;
  const show = () => {
    $('#expr', root).textContent = /[÷×−+]/.test(expr) ? expr : '';
    const v = calc(expr);
    $('#total', root).textContent = v === null ? '–' : fmt(v);
  };
  const press = (k) => {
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
  const amount = () => {
    const v = calc(expr);
    if (!v || v < 0 || v > MAX_PAISE) throw new store.UserError('Pehle sahi amount likhein.');
    return v;
  };
  $('#more', root).onclick = () => { const v = calc(expr); go('#/add/sale' + (v > 0 ? '//' + plain(v) : '')); };

  $('.qsave', root).onclick = (e) => {
    const how = e.target.closest('[data-pay]')?.dataset.pay;
    if (!expr && Date.now() - savedAt < 1000) return; // second half of a double tap
    if (how) guard(null, async () => {
      const v = amount(), typed = expr;
      expr = ''; savedAt = Date.now(); show();    // cleared at once: a double tap cannot save twice
      try {
        if (store.ledger().day(dayKey()).closed && !await ask({
          title: 'Aaj ka galla band ho chuka hai', body: html`<p>${fmt(v)} ki sale se aaj ka hisaab badal jayega.</p>`,
          buttons: [{ label: 'Wapas', value: false }, { label: 'Phir bhi save karein', value: true, kind: 'primary' }],
        })) { expr = typed; show(); return; }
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
      } catch (err) { if (!expr) { expr = typed; show(); } throw err; }
    });
  };
}
