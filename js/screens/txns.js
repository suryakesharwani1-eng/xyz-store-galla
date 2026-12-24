// Transaction register, and supplier-wise history.
import { html, $, page, amt, empty, icon, ask, guard, toast } from '../ui.js';
import * as store from '../store.js';
import { fmt, parseRupees } from '../money.js';
import { dayKey, dayStart, addDays, fmtDay, fmtTime } from '../time.js';
import { creditDelta } from '../ledger.js';
import { removeTxn } from './forms.js';
import { txnsCsv, download } from '../backup.js';

const TYPE = { sale: 'Sale', supplier: 'Supplier', expense: 'Kharcha', repayment: 'Udhaar mila', oldcredit: 'Purana baqaya', opening: 'Opening cash', closing: 'Closing cash' };
const tag = (t) => {
  const p = [];
  if (t.type === 'sale') { if (t.cash) p.push(['cash', 'Cash', t.cash]); if (t.upi) p.push(['upi', 'UPI', t.upi]); if (t.credit) p.push(['credit', 'Udhaar', t.credit]); }
  else if (t.type === 'oldcredit') p.push(['credit', 'Udhaar', t.amount]);
  else p.push([t.method, t.method === 'cash' ? 'Cash' : 'UPI', t.amount]);
  return p.map(([c, l, a]) => html`<span class="tag ${c}">${l}${p.length > 1 ? ' ' + fmt(a) : ''}</span>`);
};
const dir = (t) => (t.type === 'supplier' || t.type === 'expense' ? 'out' : t.type === 'repayment' || (t.type === 'sale' && t.credit === 0) ? 'in' : '');

export const entryRow = (t, { showDate, view } = {}) => {
  const who = view === 'credit' ? '' : t.supplier || t.category || store.customerName(t); // the khata page already shows the name
  const day = t.type === 'opening' || t.type === 'closing';
  const shown = view === 'credit' ? Math.abs(creditDelta(t)) : t.amount;
  return html`<div class="entry"><a class="ebody" href="${day ? `#/galla/${dayKey(t.at)}` : `#/edit/${t.id}`}">
    <span><b>${who || TYPE[t.type]}</b><small>${showDate ? fmtDay(dayKey(t.at)) + ', ' : ''}${t.type === 'opening' ? '' : fmtTime(t.at)}${who ? ' · ' + TYPE[t.type] : ''}${t.note ? ' · ' + t.note : ''}</small><span class="tags">${view === 'credit' ? '' : tag(t)}</span></span>
    ${view === 'credit' ? html`<span class="amt ${t.type === 'repayment' ? 'in' : ''}">${t.type === 'repayment' ? '−' : '+'}${fmt(shown)}</span>` : amt(shown, dir(t))}</a>
    <button class="iconbtn del" data-del="${t.id}" aria-label="Delete ${who || TYPE[t.type]} ${fmt(t.amount)}">×</button></div>`;
};
export function mountRows(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    guard(b, async () => {
      const m = b.dataset.del.match(/^(opening|closing)\/(.+)$/);
      if (!m) { await removeTxn(store.get('txns', b.dataset.del)); return; }
      const ok = await ask({ title: `${TYPE[m[1]]} hatayein?`, body: html`<p>${fmtDay(m[2])}. ${m[1] === 'closing' ? 'Is din ka galla phir se khul jayega.' : 'Opening pichhle din ki closing se maani jayegi.'} Purani value "Badlav ka record" mein rahegi.</p>`,
        buttons: [{ label: 'Nahi', value: false }, { label: 'Haan, hatayein', value: true, kind: 'danger' }] });
      if (!ok) return;
      await (m[1] === 'closing' ? store.reopenDay(m[2]) : store.saveOpening(m[2], null));
      toast('Hata diya');
    });
  });
}

// Filters survive moving to an edit screen and back.
const blank = () => ({ q: '', type: '', method: '', from: '', to: '' });
let flt = blank(), limit = 100;

export function filtered() {
  const l = store.ledger();
  const list = [...l.list];
  for (const d of l.days.values()) {
    if (d.openingSrc === 'entered') list.push({ id: `opening/${d.key}`, type: 'opening', method: 'cash', amount: d.opening, at: dayStart(d.key), createdAt: 0 });
    if (d.closed) list.push({ id: `closing/${d.key}`, type: 'closing', method: 'cash', amount: d.actual, createdAt: Infinity,
      at: d.closedAt && dayKey(d.closedAt) === d.key ? d.closedAt : dayStart(addDays(d.key, 1)) - 1000, note: d.note });
  }
  const q = store.nameKey(flt.q), num = q && parseRupees(q);
  return list.filter((t) => {
    const k = dayKey(t.at);
    if (flt.from && k < flt.from || flt.to && k > flt.to) return false;
    if (flt.type === 'udhaar' ? creditDelta(t) <= 0 : flt.type && t.type !== flt.type) return false;
    if (flt.method === 'credit' ? creditDelta(t) <= 0 : flt.method && !(t.type === 'sale' ? t[flt.method] > 0 : t.method === flt.method)) return false;
    if (q && !store.nameKey([t.supplier, t.category, store.customerName(t), t.note].join(' ')).includes(q) && !(num && t.amount === num)) return false;
    return true;
  }).sort((a, b) => b.at - a.at || b.createdAt - a.createdAt);
}
function listHtml() {
  const list = filtered();
  if (!list.length) return Object.values(flt).some(Boolean) ? empty('Koi entry nahi mili', 'Filter badal kar dekhein.') : empty('Abhi koi entry nahi hai', 'Pehli sale likhein, wo yahan dikhegi.', html`<a class="btn primary" href="#/add/sale">Sale likhein</a>`);
  const out = []; let cur = null;
  for (const t of list.slice(0, limit)) {
    const k = dayKey(t.at);
    if (k !== cur) { if (cur) out.push(html`</section>`); out.push(html`<h2>${k === dayKey() ? 'Aaj, ' : ''}${fmtDay(k, { weekday: true })}</h2><section class="card">`); cur = k; }
    out.push(entryRow(t));
  }
  return html`<p class="muted count">${list.length} entries</p>${out}</section>${list.length > limit ? html`<button class="btn wide" id="more">Aur dikhayein</button>` : ''}`;
}
const opt = (v, l, cur) => html`<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`;

export function render() {
  const dated = flt.from || flt.to;
  return page('Entries', html`<div class="filters">
    <input type="search" id="q" placeholder="Naam, note ya amount khojein" value="${flt.q}" aria-label="Khojein">
    <div class="two"><select id="type" aria-label="Type">${[['', 'Sab type'], ['sale', 'Sale'], ['supplier', 'Supplier payment'], ['expense', 'Kharcha'], ['udhaar', 'Udhaar diya'], ['repayment', 'Udhaar mila'], ['opening', 'Opening cash'], ['closing', 'Closing cash']].map(([v, l]) => opt(v, l, flt.type))}</select>
    <select id="method" aria-label="Payment">${[['', 'Cash, UPI, Udhaar'], ['cash', 'Cash'], ['upi', 'UPI'], ['credit', 'Udhaar']].map(([v, l]) => opt(v, l, flt.method))}</select></div>
    <details ${dated ? 'open' : ''}><summary>Date se dekhein</summary><div class="two"><label class="field"><span>Kab se</span><input type="date" id="from" value="${flt.from}"></label><label class="field"><span>Kab tak</span><input type="date" id="to" value="${flt.to}"></label></div></details>
    <div class="btnrow"><a class="btn small" href="#/suppliers">${icon('truck')} Suppliers</a><button class="btn small" id="csv">CSV export</button><button class="btn small" id="clear">Filter hatayein</button></div></div>
    <div id="list">${listHtml()}</div>`);
}
export function mount(root) {
  const redraw = () => { $('#list', root).innerHTML = listHtml(); };
  for (const id of ['q', 'type', 'method', 'from', 'to']) $('#' + id, root).oninput = (e) => { flt[id] = e.target.value; limit = 100; redraw(); };
  $('#clear', root).onclick = () => { flt = blank(); document.dispatchEvent(new Event('rerender')); };
  $('#csv', root).onclick = () => { download(`galla-entries-${dayKey()}.csv`, txnsCsv(filtered().reverse()), 'text/csv'); toast('CSV download ho gaya'); };
  $('#list', root).addEventListener('click', (e) => { if (e.target.id === 'more') { limit += 200; redraw(); } });
  mountRows($('#list', root));
}

/* ---------- suppliers ---------- */
let sq = '';
export function suppliers() {
  const m = new Map();
  for (const t of store.ledger().list) if (t.type === 'supplier') {
    const k = store.nameKey(t.supplier), g = m.get(k) || { key: k, name: t.supplier, total: 0, cash: 0, upi: 0, count: 0, entries: [] };
    g.name = t.supplier; g.total += t.amount; g[t.method] += t.amount; g.count++; g.last = t.at; g.entries.push(t); m.set(k, g);
  }
  return m;
}
const supplierList = () => {
  const list = [...suppliers().values()].filter((s) => s.key.includes(store.nameKey(sq))).sort((a, b) => b.last - a.last);
  return list.length ? html`<section class="card">${list.map((s) => html`<a class="row" href="#/supplier/${encodeURIComponent(s.key)}"><span><b>${s.name}</b><small>${s.count} payment · aakhri ${fmtDay(dayKey(s.last))}</small></span>${amt(s.total)}</a>`)}</section>`
    : empty('Koi supplier nahi mila', sq ? 'Doosra naam likhkar dekhein.' : 'Supplier payment likhte hi naam yahan aa jayega.', html`<a class="btn primary" href="#/add/supplier">Payment likhein</a>`);
};
export const renderSuppliers = () => page('Suppliers', html`<div class="filters"><input type="search" id="sq" placeholder="Supplier khojein" value="${sq}" aria-label="Supplier khojein"></div><div id="slist">${supplierList()}</div>`, { backTo: '#/txns' });
export function mountSuppliers(root) { $('#sq', root).oninput = (e) => { sq = e.target.value; $('#slist', root).innerHTML = supplierList(); }; }
export function renderSupplier(key) {
  const s = suppliers().get(key);
  if (!s) return page('Supplier', empty('Koi payment nahi', 'Is supplier ki entries nahi hain.'), { backTo: '#/suppliers' });
  return page(s.name, html`<section class="card"><div class="row strong"><span>Kul diya</span>${amt(s.total)}</div><div class="row"><span>Cash</span>${amt(s.cash)}</div><div class="row"><span>UPI</span>${amt(s.upi)}</div></section>
    <h2>Payments</h2><section class="card" id="rows">${[...s.entries].reverse().map((t) => entryRow(t, { showDate: true }))}</section>`, { backTo: '#/suppliers' });
}
