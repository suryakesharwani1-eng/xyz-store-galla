// Daily galla: counting, closing, and past closings.
import { html, $, page, empty, ask, toast, guard, go } from '../ui.js';
import * as store from '../store.js';
import { fmt, plain, parseRupees } from '../money.js';
import { dayKey, fmtDay, fmtDateTime } from '../time.js';
import { cashLines, diffTag, row } from './home.js';

export function render(key) {
  const today = dayKey();
  if (!/^\d{4}-\d\d-\d\d$/.test(key) || key > today) key = today;
  const d = store.ledger().day(key);
  return page(key === today ? 'Aaj ka galla' : 'Galla: ' + fmtDay(key), html`
    <div class="filters"><label class="field"><span>Kis din ka galla</span><input type="date" id="day" value="${key}" max="${today}"></label></div>
    ${d.changedSinceClose ? html`<div class="note bad"><b>Galla band hone ke baad hisaab badla hai</b> Band karte waqt ${fmt(d.expectedAtClose)} hona chahiye tha, ab ${fmt(d.expected)} hona chahiye. Farak naye hisaab se dikh raha hai. Gina hua cash nahi badla.</div>` : ''}
    <h2>1. Hisaab</h2><section class="card">${cashLines(d)}</section><p class="hint">UPI aur baaki udhaar isme nahi ginte.</p>
    <h2>2. Cash ginein</h2>
    <form id="close" class="card pad" novalidate><p class="hint">Sirf is din ka cash ginein. Galle mein pehle se rakha cash alag rakhein.</p>
      <label class="bigamt"><span>Is din ka gina hua cash</span><div><i>₹</i><input name="actual" inputmode="decimal" autocomplete="off" placeholder="0" value="${d.closed ? plain(d.actual) : ''}"></div></label>
      <p id="diff" role="status">${d.closed ? diffTag(d.diff) : ''}</p>
      <label class="field"><span>Farak ki wajah (optional)</span><input name="note" maxlength="200" autocomplete="off" value="${d.note}"></label>
      ${d.closed ? html`<p class="hint">Band hua: ${fmtDateTime(d.closedAt)}</p>` : ''}
      <div class="btnrow big">${d.closed ? html`<button type="button" class="btn" id="reopen">Galla kholein</button>` : ''}<button class="btn primary">${d.closed ? 'Closing badlein' : 'Galla band karein'}</button></div></form>
    <div class="btnrow"><a class="btn small" href="#/closings">Purane closing dekhein</a></div>`, { backTo: '#/home' });
}
export function mount(root, key) {
  if (!$('#close', root)) return;
  key = $('#day', root).value;
  const d = store.ledger().day(key);
  const f = $('#close', root).elements;
  $('#day', root).onchange = (e) => e.target.value && go('#/galla/' + e.target.value);
  const diff = () => {
    const a = f.actual.value.trim() === '' ? null : parseRupees(f.actual.value);
    $('#diff', root).innerHTML = a === null ? '' : diffTag(a - d.expected);
  };
  f.actual.oninput = diff;
  $('#close', root).onsubmit = (e) => { e.preventDefault(); guard(e.submitter, async () => {
    const a = f.actual.value.trim() === '' ? null : parseRupees(f.actual.value);
    if (a === null) { f.actual.focus(); throw new store.UserError('Galla ginkar cash likhein.'); }
    const n = a - d.expected;
    const ok = await ask({ title: d.closed ? 'Closing badlein?' : 'Galla band karein?', body: html`<p>${fmtDay(key)}: gina hua cash <b>${fmt(a)}</b></p><p>${diffTag(n)}</p>${d.closed ? html`<p>Pehle ${fmt(d.actual)} likha tha. Purani closing "Badlav ka record" mein rahegi.</p>` : ''}`, buttons: [{ label: 'Wapas', value: false }, { label: 'Haan, save karein', value: true, kind: 'primary' }] });
    if (!ok) return;
    await store.closeDay(key, { actual: a, note: f.note.value.trim() });
    toast('Galla band ho gaya'); document.dispatchEvent(new Event('rerender'));
  }); };
  if ($('#reopen', root)) $('#reopen', root).onclick = (e) => guard(e.target, async () => {
    if (!await ask({ title: 'Galla phir se kholein?', body: html`<p>${fmtDay(key)} ki closing (${fmt(d.actual)}) hat jayegi. Purani value "Badlav ka record" mein rahegi.</p>`, buttons: [{ label: 'Nahi', value: false }, { label: 'Haan, kholein', value: true, kind: 'danger' }] })) return;
    await store.reopenDay(key); toast('Galla khul gaya'); document.dispatchEvent(new Event('rerender'));
  });
}

export function renderClosings() {
  const l = store.ledger(), days = l.dayKeys.map((k) => l.days.get(k)).reverse();
  return page('Purane closing', days.length ? html`<section class="card">${days.map((d) => row(fmtDay(d.key, { weekday: true }),
    html`<span class="right">${d.closed ? html`<b>${fmt(d.actual)}</b>${diffTag(d.diff)}` : html`<span class="tag">Band nahi hua</span>`}</span>`,
    { href: '#/galla/' + d.key, sub: `Hona chahiye ${fmt(d.expected)}${d.changedSinceClose ? ' · band hone ke baad badla' : ''}` }))}</section>`
    : empty('Abhi koi closing nahi hai', 'Raat ko galla band karte hi report yahan aayegi.'), { backTo: '#/home' });
}
