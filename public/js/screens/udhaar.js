// Udhaar register: customer list, one customer's khata, add/edit customer.
import { html, $, page, amt, empty, toast, guard, back, go, confirmDelete } from '../ui.js';
import * as store from '../store.js';
import { fmt } from '../money.js';
import { dayKey, fmtDay, monthRange, fmtMonth } from '../time.js';
import { periodReport } from '../ledger.js';
import { entryRow, mountRows } from './txns.js';
import { udhaarCsv, download } from '../backup.js';

export const STATUS = { pending: ['Baaki', 'credit'], partial: ['Thoda mila', 'warn'], paid: ['Poora mila', 'good'], none: ['Udhaar nahi', ''], over: ['Zyada jama, check karein', 'bad'] };
const badge = (s) => html`<span class="tag ${STATUS[s][1]}">${STATUS[s][0]}</span>`;
const NONE = { given: 0, repaid: 0, balance: 0, status: 'none', entries: [] };
const sum = (id) => store.ledger().customers.get(id) || NONE;

let q = '', status = '';
function list() {
  const key = store.nameKey(q);
  const all = store.customers();
  const rows = all.map((c) => ({ c, s: sum(c.id) }))
    .filter(({ c, s }) => (!key || store.nameKey(c.name).includes(key) || (c.mobile || '').includes(key)) && (!status || s.status === status))
    .sort((a, b) => (b.s.status === 'over') - (a.s.status === 'over') || b.s.balance - a.s.balance || a.c.name.localeCompare(b.c.name));
  if (!all.length) return empty('Abhi koi udhaar nahi hai', 'Udhaar likhte hi customer ka khata yahan ban jayega.', html`<a class="btn primary" href="#/add/udhaar">Udhaar likhein</a>`);
  if (!rows.length) return empty('Koi customer nahi mila', 'Naam ya filter badal kar dekhein.');
  return html`<section class="card">${rows.map(({ c, s }) => html`<a class="row" href="#/customer/${c.id}"><span><b>${c.name}</b><small>${c.mobile || ''}${c.mobile && s.entries.length ? ' · ' : ''}${s.entries.length ? 'aakhri ' + fmtDay(dayKey(s.entries.at(-1).at)) : ''}</small></span><span class="right">${amt(s.balance)}${badge(s.status)}</span></a>`)}</section>`;
}
export function render() {
  const l = store.ledger(), ym = dayKey().slice(0, 7), r = monthRange(ym), m = periodReport(l, r.from, r.to).total;
  return page('Udhaar khata', html`
    <section class="hero"><p>Dukan ka kul baqaya</p><strong>${fmt(l.outstanding)}</strong>
      <div><span>${fmtMonth(ym)} mein diya <b>${fmt(m.saleCredit)}</b></span><span>Wapas mila <b>${fmt(m.repayCash + m.repayUpi)}</b></span></div></section>
    <div class="btnrow big"><a class="btn primary" href="#/add/udhaar">Udhaar diya</a><a class="btn green" href="#/add/repay">Udhaar mila</a></div>
    <div class="filters"><input type="search" id="q" value="${q}" placeholder="Naam ya mobile khojein" aria-label="Khojein">
      <div class="chips" id="st">${[['', 'Sab'], ['pending', 'Baaki'], ['partial', 'Thoda mila'], ['paid', 'Poora mila']].map(([v, t]) => html`<button class="chip ${v === status ? 'on' : ''}" data-v="${v}">${t}</button>`)}</div></div>
    <div id="list">${list()}</div>
    <div class="btnrow"><a class="btn small" href="#/customer-edit/new">+ Naya customer</a><button class="btn small" id="csv">CSV export</button></div>`);
}
export function mount(root) {
  const redraw = () => { $('#list', root).innerHTML = list(); };
  $('#q', root).oninput = (e) => { q = e.target.value; redraw(); };
  $('#st', root).onclick = (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    status = b.dataset.v;
    for (const c of $('#st', root).children) c.classList.toggle('on', c === b);
    redraw();
  };
  $('#csv', root).onclick = () => { download(`galla-udhaar-${dayKey()}.csv`, udhaarCsv(), 'text/csv'); toast('CSV download ho gaya'); };
}

export function renderCustomer(id) {
  const c = store.getCustomer(id);
  if (!c) return page('Customer', empty('Customer nahi mila', 'Shayad delete ho gaya hai.'), { backTo: '#/udhaar' });
  const s = sum(id);
  return page(c.name, html`
    ${s.status === 'over' ? html`<div class="note bad"><b>Baqaya se zyada jama hai</b> Do phone se ek hi repayment likhi gayi ho sakti hai. Neeche dekhkar extra entry delete karein.</div>` : ''}
    <section class="card"><div class="row strong"><span>Abhi baqaya</span><span class="right">${amt(s.balance)}${badge(s.status)}</span></div>
      <div class="row"><span>Kul udhaar diya</span>${amt(s.given)}</div><div class="row"><span>Kul wapas mila</span>${amt(s.repaid)}</div>
      ${c.mobile ? html`<a class="row" href="tel:${c.mobile}"><span>Mobile</span><b>${c.mobile}</b></a>` : ''}${c.note ? html`<div class="row"><span>${c.note}</span></div>` : ''}</section>
    <div class="btnrow big"><a class="btn primary" href="#/add/udhaar/${id}">Aur udhaar diya</a>${s.balance > 0 ? html`<a class="btn green" href="#/add/repay/${id}">Paisa mila</a>` : ''}</div>
    <h2>Poora khata</h2>${s.entries.length ? html`<section class="card" id="rows">${[...s.entries].reverse().map((t) => entryRow(t, { showDate: true, view: 'credit' }))}</section>` : empty('Khata khaali hai', 'Is customer ka koi udhaar nahi hai.')}
    <div class="btnrow"><a class="btn small" href="#/customer-edit/${id}">Naam / mobile badlein</a></div>`, { backTo: '#/udhaar' });
}

export function renderEdit(id) {
  const c = id === 'new' ? {} : store.getCustomer(id) || {};
  return page(id === 'new' ? 'Naya customer' : 'Customer badlein', html`<form id="cust" class="form" novalidate>
    <label class="field"><span>Naam</span><input name="name" maxlength="60" autocomplete="off" value="${c.name || ''}"></label>
    <label class="field"><span>Mobile (optional)</span><input name="mobile" inputmode="numeric" maxlength="10" autocomplete="off" value="${c.mobile || ''}"></label>
    <label class="field"><span>Pata / note (optional)</span><input name="note" maxlength="200" autocomplete="off" value="${c.note || ''}"></label>
    <div class="savebar">${id === 'new' ? '' : html`<button type="button" class="btn danger-o" id="del">Delete</button>`}<button class="btn primary">Save</button></div></form>`, { backTo: '#/udhaar' });
}
export function mountEdit(root, id) {
  const form = $('#cust', root), f = form.elements, newId = store.newId();
  form.onsubmit = (e) => { e.preventDefault(); guard(e.submitter, async () => {
    const prev = id === 'new' ? { id: newId } : store.getCustomer(id);
    await store.saveCustomer({ ...prev, name: f.name.value, mobile: f.mobile.value.trim(), note: f.note.value.trim() });
    toast('Customer save ho gaya'); back('#/udhaar');
  }); };
  if ($('#del', root)) $('#del', root).onclick = (e) => guard(e.target, async () => {
    const c = store.getCustomer(id);
    if (sum(id).entries.length || store.live('txns').some((t) => t.customerId === id)) { await store.deleteCustomer(id); return; }
    if (await confirmDelete(c.name)) { await store.deleteCustomer(id); toast('Customer delete ho gaya'); go('#/udhaar'); }
  });
}
export { mountRows };
