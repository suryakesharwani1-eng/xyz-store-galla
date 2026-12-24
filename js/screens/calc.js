// Calculator. It only calculates: nothing is saved unless the owner sends the answer to the sale box on Home.
import { html, $, page, toast, go } from '../ui.js';
import { fmt, plain, calc, MAX_PAISE } from '../money.js';

const KEYS = ['C', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '.', '0', '00', '='];
const OPS = '÷×−+';
const NAMES = { C: 'Sab mitayein', '⌫': 'Ek mitayein', '÷': 'Bhaag', '×': 'Guna', '−': 'Ghatayein', '+': 'Jodein', '=': 'Jawab' };
const keypad = (keys) => html`<div class="keys">${keys.map((k) => html`<button type="button" class="${OPS.includes(k) ? 'op' : k === '=' ? 'eq' : k === 'C' || k === '⌫' ? 'fn' : ''}" data-k="${k}" aria-label="${NAMES[k] || k}">${k}</button>`)}</div>`;

export const render = () => page('Calculator', html`<div class="quick">
  <div class="qshow"><small id="expr"></small><output id="total">₹0</output></div>
  ${keypad(KEYS)}
  <button type="button" class="btn wide" id="use">Is amount ki sale likhein</button>
</div>`, { backTo: '#/home', action: html`<span></span>` });


function pad(root) {
  let expr = '', answered = false;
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
  return { get: () => expr };
}

export function mount(root) {
  $('#toast').className = ''; // an old message would cover the display
  const p = pad(root);
  $('#use', root).onclick = () => { const v = calc(p.get()); if (v > 0 && v <= MAX_PAISE) go('#/home/' + plain(v)); else toast('Pehle hisaab karein.', 'bad'); };
}
