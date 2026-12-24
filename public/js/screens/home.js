import { html, page, icon, amt } from '../ui.js';
import * as store from '../store.js';
import { fmt } from '../money.js';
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

export function render() {
  const today = dayKey(), l = store.ledger(), d = l.day(today);
  const openDay = l.dayKeys.filter((k) => k < today && k >= addDays(today, -7) && !l.days.get(k).closed && l.days.get(k).count > 0).at(-1);
  const act = (href, ic, label, cls) => html`<a class="act ${cls}" href="${href}">${icon(ic)}<span>${label}</span></a>`;
  const notes = [];
  if (d.openingSrc === 'none') notes.push(html`<a class="note" href="#/galla/${today}"><b>Opening cash likhein</b> Aaj subah galle mein kitna cash tha?</a>`);
  else if (d.openingSrc !== 'entered') notes.push(html`<a class="note" href="#/galla/${today}"><b>Opening cash ${fmt(d.opening)} maana hai</b> ${d.openingSrc === 'closing' ? `${fmtDay(d.suggested.from)} ki closing se.` : `${fmtDay(d.suggested.from)} ka galla band nahi hua tha, isliye andaaza hai.`} Badalna ho to touch karein.</a>`);
  if (openDay) notes.push(html`<a class="note" href="#/galla/${openDay}"><b>${fmtDay(openDay)} ka galla band nahi hua</b> Abhi band karein</a>`);
  if (d.expected < 0) notes.push(html`<div class="note bad"><b>Galla minus mein dikh raha hai</b> Opening cash ya koi cash entry chhoot gayi hai.</div>`);
  if (d.changedSinceClose) notes.push(html`<a class="note" href="#/galla/${today}"><b>Galla band hone ke baad entry badli hai</b> Dobara ginkar check karein</a>`);
  return page(store.shopName(), html`
    <section class="hero"><p>${fmtDay(today, { weekday: true })} · Galle mein cash hona chahiye</p><strong>${fmt(d.expected)}</strong>
      <div><span>Aaya <b>+${fmt(d.cashIn)}</b></span><span>Gaya <b>−${fmt(d.cashOut)}</b></span><span>${d.closed ? html`Gina <b>${fmt(d.actual)}</b>` : 'Galla khula hai'}</span></div></section>
    <nav class="acts" aria-label="Nayi entry">
      ${act('#/quick', 'plus', 'Sale likhein', 'main')}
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
      ${row('Aaj ki entries', html`<b>${d.count}</b>`, { href: '#/txns' })}</section>`);
}
