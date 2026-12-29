import { html, $, page, icon, amt, ask, guard, go } from '../ui.js';
import * as store from '../store.js';
import { fmt, plain, parseRupees } from '../money.js';
import { dayKey, addDays, fmtDay } from '../time.js';

export const row = (label, value, { dir, sub, href, strong } = {}) => html`<${href ? html`a href="${href}"` : 'div'} class="row ${strong ? 'strong' : ''}"><span>${label}${sub ? html`<small>${sub}</small>` : ''}</span>${typeof value === 'number' ? amt(value, dir) : value}</${href ? 'a' : 'div'}>`;

/** The cash formula, line by line. Also used on the closing screen. */
export const cashLines = (d) => html`
  ${row('Opening cash', d.opening)}
  ${row('Cash sale', d.saleCash, { dir: 'in' })}
  ${row('Udhaar wapas (cash)', d.repayCash, { dir: 'in' })}
  ${row('Supplier ko cash', d.supCash, { dir: 'out' })}
  ${row('Kharcha cash', d.expCash, { dir: 'out' })}
  ${row('Galle mein hona chahiye', d.expected, { strong: true })}`;
export const diffText = (n) => (n === 0 ? 'Barabar' : n < 0 ? `${fmt(-n)} kam` : `${fmt(n)} zyada`);
export const diffTag = (n) => html`<span class="tag ${n === 0 ? 'good' : n < 0 ? 'bad' : 'warn'}">${diffText(n)}</span>`;

/** Rest of Home. Redrawn after every save, while the sale box above stays put. */
function rest() {
  const today = dayKey(), l = store.ledger(), d = l.day(today);
  const openDay = l.dayKeys.filter((k) => k < today && k >= addDays(today, -7) && !l.days.get(k).closed && l.days.get(k).count > 0).at(-1);
  const act = (href, ic, label, cls) => html`<a class="act ${cls}" href="${href}">${icon(ic)}<span>${label}</span></a>`;
  const notes = [];
  if (d.openingSrc === 'none') notes.push(html`<a class="note" href="#/galla/${today}"><b>Opening cash likhein</b> Aaj subah galle mein kitna cash tha?</a>`);
  else if (d.openingSrc !== 'entered') notes.push(html`<a class="note" href="#/galla/${today}"><b>Opening cash ${fmt(d.opening)} maana hai</b> ${d.openingSrc === 'closing' ? `${fmtDay(d.suggested.from)} ki closing se.` : `${fmtDay(d.suggested.from)} ka galla band nahi hua tha, isliye andaaza hai.`} Badalna ho to touch karein.</a>`);
  if (openDay) notes.push(html`<a class="note" href="#/galla/${openDay}"><b>${fmtDay(openDay)} ka galla band nahi hua</b> Abhi band karein</a>`);
  if (d.expected < 0) notes.push(html`<div class="note bad"><b>Galla minus mein dikh raha hai</b> Opening cash ya koi cash entry chhoot gayi hai.</div>`);
  if (d.changedSinceClose) notes.push(html`<a class="note" href="#/galla/${today}"><b>Galla band hone ke baad entry badli hai</b> Dobara ginkar check karein</a>`);
  return html`
    <section class="hero"><p>${fmtDay(today, { weekday: true })} · Galle mein cash hona chahiye</p><strong>${fmt(d.expected)}</strong>
      <div><span>Aaya <b>+${fmt(d.cashIn)}</b></span><span>Gaya <b>−${fmt(d.cashOut)}</b></span><span>${d.closed ? html`Gina <b>${fmt(d.actual)}</b>` : 'Galla khula hai'}</span></div></section>
    <nav class="acts" aria-label="Nayi entry">
      ${act('#/add/udhaar', 'book', 'Udhaar diya', '')}${act('#/add/repay', 'down', 'Udhaar mila', 'in')}
      ${act('#/add/supplier', 'truck', 'Supplier ko diya', 'out')}${act('#/add/expense', 'receipt', 'Kharcha', 'out')}
      ${act('#/calc', 'calc', 'Calculator', '')}${act('#/galla/' + today, 'lock', d.closed ? 'Galla band ✓' : 'Galla band karein', 'close')}</nav>
    ${notes}
    <h2>Aaj ki bikri</h2><section class="card">
      ${row('Total sale', d.sales, { strong: true, sub: 'Cash + UPI + Udhaar' })}
      ${row('Cash sale', d.saleCash, { dir: 'in', sub: 'Galle mein aaya' })}
      ${row('UPI sale', d.saleUpi, { dir: 'in', sub: 'Bank mein aaya' })}
      ${row('Udhaar sale', d.saleCredit, { sub: 'Paisa abhi nahi mila' })}</section>
    <h2>Aaj ka cash hisaab</h2><section class="card">${cashLines(d)}
      ${row('Gina hua cash', d.closed ? d.actual : html`<span class="muted">Abhi nahi gina</span>`)}
      ${d.closed ? row('Farak', diffTag(d.diff)) : ''}</section>
    <h2>Aur jaankari</h2><section class="card">
      ${row('Supplier payment', d.supCash + d.supUpi, { dir: 'out', sub: `Cash ${fmt(d.supCash)} · UPI ${fmt(d.supUpi)}` })}
      ${row('Dukan ka kharcha', d.expCash + d.expUpi, { dir: 'out', sub: `Cash ${fmt(d.expCash)} · UPI ${fmt(d.expUpi)}` })}
      ${row('Udhaar wapas UPI se', d.repayUpi, { dir: 'in' })}
      ${row('Kul baqaya udhaar', l.outstanding, { href: '#/udhaar' })}
      ${row('Aaj ki entries', html`<b>${d.count}</b>`, { href: '#/txns' })}</section>`;
}

const HINT = 'Amount likhein, phir CASH ya UPI';
const GOES = { cash: 'Galle mein', upi: 'Bank mein' };
const payBtn = (how, ic, label, cls) => html`<button type="button" class="btn ${cls}" data-pay="${how}"><span>${icon(ic)}${label}</span><small>${GOES[how]}</small></button>`;
export const render = () => page(store.shopName(), html`
  <form class="salebox" id="sale" novalidate>
    <label class="bigamt"><span>Sale ka amount</span><div><i>₹</i><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" maxlength="14"></div></label>
    <div class="qsave">${payBtn('cash', 'cash', 'CASH', 'green')}${payBtn('upi', 'phone', 'UPI', 'upi')}</div>
    <div class="qlast" id="last" role="status"><span>${HINT}</span></div>
    <button type="button" class="linkbtn" id="more">Udhaar ya split sale</button>
  </form><div id="rest">${rest()}</div>`);
export const update = (root) => { $('#rest', root).innerHTML = rest(); };

export function mount(root, preset) {
  const form = $('#sale', root), input = form.elements.amount, last = $('#last', root);
  let savedAt = 0;
  /** The buttons show the exact amount one tap will save. */
  const setAmount = (text) => {
    input.value = text;
    paint();
  };
  const paint = () => {
    const v = parseRupees(input.value);
    for (const b of form.querySelectorAll('[data-pay]')) $('small', b).textContent = v ? fmt(v) : GOES[b.dataset.pay];
  };
  if (preset) { // answer sent from the calculator; drop it from the address so it can never refill itself
    if (parseRupees(preset)) setAmount(preset);
    history.replaceState(history.state, '', '#/home');
  }
  const say = (text, cls = '') => { last.className = 'qlast ' + cls; last.innerHTML = html`<span>${text}</span>`; };
  input.oninput = () => { paint(); if (last.classList.contains('bad')) say(HINT); };
  form.onsubmit = (e) => { e.preventDefault(); say('Ab CASH ya UPI dabayein'); };
  $('#more', root).onclick = () => { const v = parseRupees(input.value); go('#/add/sale' + (v ? '//' + plain(v) : '')); };
  const bar = $('.qsave', root);
  bar.onpointerdown = bar.onmousedown = (e) => e.preventDefault(); // keyboard stays open for the next sale
  bar.onclick = (e) => {
    const how = e.target.closest('[data-pay]')?.dataset.pay;
    if (!how || (!input.value && Date.now() - savedAt < 1000)) return; // second half of a double tap
    guard(null, async () => {
      const typed = input.value, v = parseRupees(typed);
      if (!v) { say('Pehle sahi amount likhein, jaise 160 ya 160.50', 'bad'); input.focus(); return; }
      setAmount(''); savedAt = Date.now(); // cleared at once: a double tap cannot save twice
      try {
        if (store.ledger().day(dayKey()).closed && !await ask({
          title: 'Aaj ka galla band ho chuka hai', body: html`<p>${fmt(v)} ki sale se aaj ka hisaab badal jayega.</p>`,
          buttons: [{ label: 'Wapas', value: false }, { label: 'Phir bhi save karein', value: true, kind: 'primary' }],
        })) { setAmount(typed); return; }
        const id = store.newId();
        await store.saveTxn({ id, type: 'sale', amount: v, cash: how === 'cash' ? v : 0, upi: how === 'upi' ? v : 0, credit: 0, at: Date.now(), note: '' });
        last.className = 'qlast ok ' + how;
        last.innerHTML = html`<b>✓ ${fmt(v)} ${how === 'cash' ? 'Cash' : 'UPI'} save hua</b><button type="button">Undo</button>`;
        $('button', last).onclick = (ev) => guard(ev.target, async () => { await store.deleteTxn(id); say(`${fmt(v)} ki entry hata di`); });
      } catch (err) { if (!input.value) setAmount(typed); throw err; }
    });
  };
}
