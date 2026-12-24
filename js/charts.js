// Small SVG charts for a phone screen. Tap or slide over a chart to read a day.
import { html } from './ui.js';
import { fmt } from './money.js';
import { fmtDay } from './time.js';

const W = 360, H = 170, L = 44, R = 6, T = 14, B = 20;
const compact = (paise) => {
  const r = Math.abs(paise) / 100, s = paise < 0 ? '−' : '';
  const f = (n) => String(+n.toFixed(1));
  return s + (r >= 1e7 ? f(r / 1e7) + 'Cr' : r >= 1e5 ? f(r / 1e5) + 'L' : r >= 1e4 ? f(r / 1e3) + 'K' : r.toLocaleString('en-IN'));
};
function ticks(min, max) {
  const span = Math.max(max - min, 10000);
  const raw = span / 3, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw);
  const out = [];
  for (let v = Math.floor(min / step) * step; ; v += step) { out.push(v); if (v >= max && out.length > 1) break; }
  return out;
}
/** Bar with rounded data-end and a square foot on the baseline. */
function bar(x, w, y0, y1) {
  const h = Math.abs(y1 - y0); if (h < 0.5) return '';
  const r = Math.min(4, w / 2, h), d = y1 < y0 ? 1 : -1;
  return `M${x} ${y0}V${y1 + d * r}Q${x} ${y1} ${x + r} ${y1}H${x + w - r}Q${x + w} ${y1} ${x + w} ${y1 + d * r}V${y0}Z`;
}
/**
 * days: [{key, ...}]  series: [{name, cls, value(day), kind:'bar'|'line'}]
 * All series share one axis. `down:true` draws the bar below zero.
 */
export function chart(id, title, sub, days, series) {
  const val = (s, d) => { const v = s.value(d); return v == null ? null : s.down ? -v : v; };
  const all = days.flatMap((d) => series.map((s) => val(s, d))).filter((v) => v != null);
  const tk = ticks(Math.min(0, ...all), Math.max(0, ...all));
  const lo = tk[0], hi = tk.at(-1);
  const y = (v) => +(T + (H - T - B) * (1 - (v - lo) / (hi - lo))).toFixed(1);
  const slot = (W - L - R) / days.length, bw = Math.min(24, Math.max(2, slot - 2));
  const x = (i) => +(L + slot * i + slot / 2).toFixed(1);
  const every = Math.ceil(days.length / 6);
  const marks = series.map((s) => {
    if (s.kind === 'line') {
      let path = '', pen = false;
      days.forEach((d, i) => { const v = val(s, d); if (v == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i)} ${y(v)}`; pen = true; });
      return html`<path class="line ${s.cls}" d="${path}"/>${days.map((d, i) => { const v = val(s, d); return v == null ? '' : html`<circle class="dot ${s.cls}" cx="${x(i)}" cy="${y(v)}" r="${days.length > 15 ? 2.5 : 4}"/>`; })}`;
    }
    return html`<path class="${s.cls}" d="${days.map((d, i) => bar(x(i) - bw / 2, bw, y(0), y(val(s, d) ?? 0))).join('')}"/>`;
  });
  return html`<figure class="chart" id="${id}">
    <figcaption><b>${title}</b><span>${sub}</span></figcaption>
    ${series.length > 1 ? html`<div class="legend">${series.map((s) => html`<span><i class="${s.cls}"></i>${s.name}</span>`)}</div>` : ''}
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}. Poore aankde neeche table mein hain.">
      ${tk.map((v) => html`<line class="${v === 0 ? 'zero' : 'grid'}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 5}" y="${y(v) + 3.5}" text-anchor="end">${compact(v)}</text>`)}
      <line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/>${marks}
      ${days.map((d, i) => (i % every ? '' : html`<text x="${x(i)}" y="${H - 5}" text-anchor="middle">${+d.key.slice(8)}</text>`))}
    </svg><output>Kisi din ko dekhne ke liye chart par touch karein</output></figure>`;
}
export function mountChart(root, days, series) {
  const svg = root.querySelector('svg'), out = root.querySelector('output'), cross = root.querySelector('.cross');
  const slot = (W - L - R) / days.length;
  const at = (e) => {
    const b = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(days.length - 1, Math.floor(((e.clientX - b.left) / b.width * W - L) / slot)));
    const cx = L + slot * i + slot / 2;
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
    out.innerHTML = html`<b>${fmtDay(days[i].key)}</b> ${series.map((s) => { const v = s.value(days[i]); return html`<span><i class="${s.cls}"></i>${s.name}: <b>${v == null ? 'darj nahi' : fmt(v)}</b></span>`; })}`;
  };
  svg.onpointermove = at; svg.onpointerdown = at;
}
