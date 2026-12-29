import { html, $, page, empty, toast, signed } from '../ui.js';
import * as store from '../store.js';
import { fmt } from '../money.js';
import { dayKey, addDays, monthRange, fmtMonth, fmtDay } from '../time.js';
import { periodReport } from '../ledger.js';
import { chart, mountChart } from '../charts.js';
import { reportCsv, download } from '../backup.js';
import { row, diffText } from './home.js';

let mode = 'month', ym = null, from = '', to = '';
const range = () => (mode === 'month' ? monthRange(ym) : { from: from || dayKey(), to: to || dayKey() });
const SERIES = {
  sales: [{ name: 'Total sale', cls: 'c-sale', value: (d) => d.sales }],
  cash: [{ name: 'Cash aaya', cls: 'c-in', value: (d) => d.cashIn }, { name: 'Cash gaya', cls: 'c-out', value: (d) => d.cashOut, down: true }],
  closing: [{ name: 'Gina hua cash', cls: 'c-sale', kind: 'line', value: (d) => d.actual }],
};

/** Charts keep days with no entry as gaps, so the date axis stays honest. */
function chartDays(r) {
  const l = store.ledger(), last = r.days.at(-1)?.key, out = [];
  for (let k = r.days[0]?.key; k && k <= last; k = addDays(k, 1)) out.push(l.day(k));
  return out.length <= 93 ? out : r.days;
}

export function render() {

  ym ??= dayKey().slice(0, 7);
  const { from: a, to: b } = range(), r = periodReport(store.ledger(), a, b), t = r.total, cd = chartDays(r);
  const now = +dayKey().slice(0, 4), first = Math.min(now - 1, +(store.ledger().dayKeys[0] || dayKey()).slice(0, 4));
  const years = Array.from({ length: now - first + 1 }, (_, i) => now - i);
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const label = mode === 'month' ? fmtMonth(ym) : `${fmtDay(a)} se ${fmtDay(b)}`;
  return page('Reports', html`<div class="filters">
      <div class="chips" id="mode"><button class="chip ${mode === 'month' ? 'on' : ''}" data-v="month">Mahina</button><button class="chip ${mode === 'range' ? 'on' : ''}" data-v="range">Date se date</button></div>
      ${mode === 'month' ? html`<div class="two"><select id="m" aria-label="Mahina">${months.map((m) => html`<option value="${m}" ${ym.endsWith('-' + m) ? 'selected' : ''}>${fmtMonth('2000-' + m).slice(0, 3)}</option>`)}</select><select id="y" aria-label="Saal">${years.map((y) => html`<option ${ym.startsWith(String(y)) ? 'selected' : ''}>${y}</option>`)}</select></div>`
      : html`<div class="two"><label class="field"><span>Kab se</span><input type="date" id="from" value="${a}"></label><label class="field"><span>Kab tak</span><input type="date" id="to" value="${b}"></label></div>`}</div>
    ${!r.days.length ? empty(`${label}: koi entry nahi`, 'Doosra mahina ya date chunein.') : html`
    <section class="hero"><p>${label} ki total sale</p><strong>${fmt(t.sales)}</strong><div><span>Cash aaya <b>${signed('+', r.cashIn)}</b></span><span>Cash gaya <b>${signed('−', r.cashOut)}</b></span></div></section>
    <p class="hint">Sale, cash aur munafa alag cheezein hain. Sale mein udhaar bhi hai, cash mein nahi. Munafa (profit) ye app nahi nikalta.</p>
    <h2>Bikri</h2><section class="card">${row('Cash sale', t.saleCash, { dir: 'in' })}${row('UPI sale', t.saleUpi, { dir: 'in' })}${row('Udhaar sale', t.saleCredit)}${row('Total sale', t.sales, { strong: true })}</section>
    <h2>Udhaar</h2><section class="card">${row('Udhaar diya', t.saleCredit)}${t.oldCredit ? row('Purana baqaya joda', t.oldCredit, { sub: 'Sale mein nahi ginta' }) : ''}${row('Wapas mila, cash', t.repayCash, { dir: 'in' })}${row('Wapas mila, UPI', t.repayUpi, { dir: 'in' })}${row(`${fmtDay(b)} tak baqaya`, r.outstandingAtEnd, { strong: true })}</section>
    <h2>Diya gaya paisa</h2><section class="card">${row('Supplier, cash', t.supCash, { dir: 'out' })}${row('Supplier, UPI', t.supUpi, { dir: 'out' })}${row('Kharcha, cash', t.expCash, { dir: 'out' })}${row('Kharcha, UPI', t.expUpi, { dir: 'out' })}</section>
    <h2>Cash</h2><section class="card">${row('Kul cash aaya', r.cashIn, { dir: 'in', sub: 'Cash sale + cash mein udhaar wapas' })}${row('Kul cash gaya', r.cashOut, { dir: 'out', sub: 'Cash supplier + cash kharcha' })}
      ${row('Aakhri closing cash', r.lastClosed ? r.lastClosed.actual : html`<span class="muted">Koi closing nahi</span>`, { sub: r.lastClosed ? fmtDay(r.lastClosed.key) : '' })}${row('Kul entries', html`<b>${t.count}</b>`)}</section>
    ${chart('ch-sales', 'Din ke hisaab se sale', 'Cash, UPI aur udhaar milakar', cd, SERIES.sales)}
    ${chart('ch-cash', 'Cash aaya aur gaya', 'Upar aaya, neeche gaya. UPI shamil nahi.', cd, SERIES.cash)}
    ${r.lastClosed ? chart('ch-close', 'Closing cash', 'Har din gina hua cash', cd, SERIES.closing) : ''}
    <h2>Din ka hisaab</h2><div class="tablewrap" tabindex="0"><table><thead><tr><th>Din</th><th>Sale</th><th>Cash aaya</th><th>Cash gaya</th><th>Closing</th><th>Farak</th></tr></thead>
      <tbody>${[...r.days].reverse().map((d) => html`<tr><th><a href="#/galla/${d.key}">${fmtDay(d.key).slice(0, 6)}</a>${d.changedSinceClose ? ' *' : ''}</th><td>${fmt(d.sales)}</td><td>${fmt(d.cashIn)}</td><td>${fmt(d.cashOut)}</td><td>${d.closed ? fmt(d.actual) : '–'}</td><td>${d.closed ? html`<span class="${d.diff < 0 ? 'neg' : ''}">${diffText(d.diff)}</span>` : '–'}</td></tr>`)}</tbody></table></div>
      ${r.days.some((d) => d.changedSinceClose) ? html`<p class="hint">* Galla band hone ke baad is din ki entry badli gayi.</p>` : ''}
    ${r.categories.length ? html`<h2>Kharcha, category ke hisaab se</h2><section class="card">${r.categories.map((c) => row(c.name, c.total, { dir: 'out', sub: `Cash ${fmt(c.cash)} · UPI ${fmt(c.upi)}` }))}</section>` : ''}
    ${r.suppliers.length ? html`<h2>Supplier ke hisaab se</h2><section class="card">${r.suppliers.map((c) => row(c.name, c.total, { dir: 'out', sub: `Cash ${fmt(c.cash)} · UPI ${fmt(c.upi)}`, href: `#/supplier/${encodeURIComponent(store.nameKey(c.name))}` }))}</section>` : ''}
    <div class="btnrow big"><button class="btn" id="csv">Report CSV export</button></div>`}
    <div class="btnrow"><a class="btn small" href="#/closings">Purane closing</a><a class="btn small" href="#/audit">Badlav ka record</a></div>`);
}
export function mount(root) {
  const again = () => document.dispatchEvent(new Event('rerender'));
  $('#mode', root).onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; if (b.dataset.v === 'range' && !from) ({ from, to } = monthRange(ym)); mode = b.dataset.v; if (to > dayKey()) to = dayKey(); again(); };
  for (const id of ['m', 'y']) if ($('#' + id, root)) $('#' + id, root).onchange = () => { ym = `${$('#y', root).value}-${$('#m', root).value}`; again(); };
  if ($('#from', root)) $('#from', root).onchange = (e) => { from = e.target.value || from; if (to < from) to = from; again(); };
  if ($('#to', root)) $('#to', root).onchange = (e) => { to = e.target.value || to; if (to < from) from = to; again(); };
  const { from: a, to: b } = range(), r = periodReport(store.ledger(), a, b);
  for (const [id, s] of [['ch-sales', SERIES.sales], ['ch-cash', SERIES.cash], ['ch-close', SERIES.closing]]) if ($('#' + id, root)) mountChart($('#' + id, root), chartDays(r), s);
  if ($('#csv', root)) $('#csv', root).onclick = () => { download(`galla-report-${a}-to-${b}.csv`, reportCsv(r), 'text/csv'); toast('CSV download ho gaya'); };
}
