import { html, $, page, empty, ask, toast, guard } from '../ui.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import * as backup from '../backup.js';
import { getMeta, setMeta } from '../db.js';
import { fmt } from '../money.js';
import { dayKey, fmtDay, fmtDateTime } from '../time.js';
import { row } from './home.js';

export const SYNC = {
  off: ['Sirf phone mein', 'warn'], signedout: ['Login nahi', 'warn'], synced: ['Synced', 'good'],
  pending: ['Pending sync', 'warn'], syncing: ['Sync ho raha hai', ''], failed: ['Sync failed', 'bad'],
};
export const install = { event: null };
let dismissed = new Set(), lastBackup = null, persisted = null;
export async function loadLocal() {
  dismissed = new Set(await getMeta(store.getDb(), 'dismissed') || []);
  lastBackup = await getMeta(store.getDb(), 'lastBackup') || null;
  persisted = await navigator.storage?.persisted?.().catch(() => null);
}
export const lastBackupAt = () => lastBackup;
export const openConflicts = () => store.live('audit').filter((a) => a.action === 'conflict' && !dismissed.has(a.id));

function cloudCard() {
  const s = sync.status, n = store.pendingCount();
  const line = html`<div class="row"><span>Cloud backup<small>${s.message || (s.lastSync ? 'Aakhri sync: ' + fmtDateTime(s.lastSync) : '')}</small></span><span class="tag ${SYNC[s.state][1]}">${SYNC[s.state][0]}${s.state === 'pending' && n ? ` (${n})` : ''}</span></div>`;
  if (s.state === 'off') return html`${line}<p class="pad hint">Firebase abhi joda nahi gaya hai (docs/FIREBASE_SETUP.md). Tab tak roz "Backup file banayein" dabayein aur file Google Drive ya WhatsApp par rakhein.</p>`;
  if (s.state === 'signedout') return html`${line}<form id="login" class="pad" novalidate>
    <label class="field"><span>Email</span><input name="email" type="email" autocomplete="username"></label>
    <label class="field"><span>Password</span><input name="pw" type="password" autocomplete="current-password"></label>
    <div class="btnrow big"><button class="btn" value="up">Naya account</button><button class="btn primary" value="in">Login</button></div>
    <button class="linkbtn" value="reset">Password bhool gaye?</button></form>`;
  return html`${line}${row('Account', html`<span class="muted">${s.email}</span>`)}<div class="btnrow pad"><button class="btn small" id="syncnow">Abhi sync karein</button><button class="btn small" id="requeue">Poora data dobara bhejein</button><button class="btn small" id="logout">Logout</button></div>`;
}
export function render() {
  const c = openConflicts().length;
  const standalone = matchMedia('(display-mode: standalone)').matches;
  return page('Settings', html`
    ${c ? html`<a class="note bad" href="#/conflicts"><b>${c} entry do phone par alag badli gayi</b> Dekhkar sahi wali chunein</a>` : ''}
    <h2>Cloud backup aur sync</h2><section class="card" id="cloud">${cloudCard()}</section>
    <h2>Backup file</h2><section class="card pad">
      <p class="hint">${lastBackup ? `Aakhri backup file: ${fmtDateTime(lastBackup)}` : 'Abhi tak koi backup file nahi bani.'} Backup mein customer ke naam aur number hote hain, sambhal kar rakhein.</p>
      <div class="btnrow big"><button class="btn primary" id="bk">Backup file banayein</button></div>
      <div class="btnrow"><button class="btn small" id="test">Backup test karein</button><label class="btn small">Backup se wapas layein<input type="file" id="file" accept=".json,application/json" hidden></label></div></section>
    <h2>CSV export (Excel)</h2><section class="card pad"><div class="btnrow"><button class="btn small" id="csvt">Saari entries</button><button class="btn small" id="csvu">Udhaar list</button><a class="btn small" href="#/reports">Mahine ki report</a></div></section>
    <h2>Dukan</h2><section class="card"><form id="shop" class="pad inline"><label class="field grow"><span>Dukan ka naam</span><input name="name" maxlength="40" value="${store.shopName()}"></label><button class="btn">Save</button></form>
      ${row('Currency', 'INR (₹)')}${row('Timezone', 'Asia/Kolkata')}</section>
    <h2>Phone par app</h2><section class="card pad">${standalone ? html`<p>✓ App phone mein install hai.</p>` : html`<p>Chrome mein <b>⋮ menu → Add to Home screen → Install</b> karein. Phir app icon se, bina internet ke bhi khulega.</p>${install.event ? html`<div class="btnrow big"><button class="btn primary" id="inst">App install karein</button></div>` : ''}`}
      <p class="hint">${persisted ? '✓ Phone ne data ko surakshit storage diya hai.' : 'Phone storage bhar jaye to browser data hata sakta hai. App install karein aur backup rakhein.'}</p>
      <p class="hint">App lock: phone ka apna screen lock ya App Lock istemal karein. App ka alag PIN isliye nahi hai kyunki browser app mein wo asli suraksha nahi deta.</p></section>
    <h2>Record</h2><section class="card">${row('Badlav ka record', '', { href: '#/audit', sub: 'Kaunsi entry kab badli ya delete hui' })}${row('Purane closing', '', { href: '#/closings' })}</section>
    <h2>Data hatayein</h2><section class="card pad"><p class="hint">Is phone ka saara data hat jayega. Cloud ka data nahi hatta.</p><div class="btnrow"><button class="btn danger-o" id="wipe">Is phone ka data hatayein</button></div></section>`);
}
/** Refresh only the cloud card, unless the owner is typing in it. */
export function refreshCloud(root) {
  const el = $('#cloud', root);
  if (el && !el.contains(document.activeElement?.closest?.('input'))) { el.innerHTML = cloudCard(); mountCloud(root); }
}
const again = () => document.dispatchEvent(new Event('rerender'));

function mountCloud(root) {
  const login = $('#login', root);
  if (login) login.onsubmit = (e) => { e.preventDefault(); guard(e.submitter, async () => {
    const email = login.elements.email.value.trim(), pw = login.elements.pw.value, v = e.submitter.value;
    if (!email) throw new store.UserError('Email likhein.');
    if (v === 'reset') { await sync.resetPassword(email); toast('Password badalne ka link email par bheja'); return; }
    if (!pw) throw new store.UserError('Password likhein.');
    await (v === 'up' ? sync.signUp(email, pw) : sync.signIn(email, pw));
    document.activeElement?.blur(); toast('Login ho gaya'); again();
  }); };
  const on = (id, fn) => { const b = $(id, root); if (b) b.onclick = () => guard(b, fn); };
  on('#syncnow', () => sync.syncNow());
  on('#logout', async () => { await sync.signOut(); again(); });
  on('#requeue', async () => { await store.requeueAll(); await sync.syncNow(); toast('Poora data cloud se mila liya'); });
}
async function makeFile() {
  const f = await backup.downloadBackup();
  lastBackup = Date.now(); await setMeta(store.getDb(), 'lastBackup', lastBackup);
  return f;
}
const facts = (s) => html`<ul><li>${s.entries} entries, ${s.customers} customers, ${s.days} din</li>${s.first ? html`<li>${fmtDay(dayKey(s.first))} se ${fmtDay(dayKey(s.last))}</li>` : ''}<li>Kul sale ${fmt(s.sales)}, baqaya ${fmt(s.outstanding)}</li></ul>`;

export function mount(root) {
  mountCloud(root);
  const on = (id, fn) => { const b = $(id, root); if (b) b.onclick = () => guard(b, fn); };
  on('#bk', async () => { toast(`${await makeFile()} download ho gayi`); again(); });
  on('#test', async () => { const s = await backup.testBackup(); await ask({ title: '✓ Backup test pass', body: html`<p>Backup bana, alag jagah wapas laya gaya aur aapke data se mila. Asli data nahi chheda.</p>${facts(s)}`, buttons: [{ label: 'Theek hai', value: true, kind: 'primary' }] }); });
  on('#csvt', () => backup.download(`galla-entries-${dayKey()}.csv`, backup.txnsCsv(store.ledger().list), 'text/csv'));
  on('#csvu', () => backup.download(`galla-udhaar-${dayKey()}.csv`, backup.udhaarCsv(), 'text/csv'));
  on('#inst', async () => { const e = install.event; install.event = null; await e.prompt(); again(); });
  $('#shop', root).onsubmit = (e) => { e.preventDefault(); guard(e.submitter, async () => { await store.saveShop(e.target.elements.name.value); toast('Naam save ho gaya'); }); };
  $('#file', root).onchange = (e) => { const file = e.target.files[0]; e.target.value = ''; if (file) guard(null, () => restoreFlow(file)); };
  on('#wipe', async () => {
    const n = store.pendingCount(), safe = sync.status.email && !n;
    const go = await ask({
      title: 'Is phone ka SAARA data hatayein?', typeToConfirm: 'DELETE',
      body: html`<p class="warn">${safe ? 'Sab entries cloud par hain, dobara login karke wapas aa jayengi.' : sync.status.email ? `${n} badlav abhi cloud par NAHI gaye. Wo hamesha ke liye chale jayenge.` : 'Cloud backup chalu nahi hai. Backup file ke bina data kabhi wapas nahi aayega.'}</p><p>Hatane se pehle ek backup file apne aap download hogi.</p>`,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Hatayein', value: true, kind: 'danger' }],
    });
    if (!go) return;
    await makeFile();
    if (!await ask({ title: 'Backup file mil gayi?', body: html`<p>Phone ke Downloads mein file dekh lein, phir hi aage badhein.</p>`, buttons: [{ label: 'Nahi, ruk jayein', value: false }, { label: 'Haan, data hatayein', value: true, kind: 'danger' }] })) return;
    if (sync.status.email) await sync.signOut();
    await store.wipeLocal(); await loadLocal();
    toast('Is phone ka data hat gaya'); again();
  });
}
async function restoreFlow(file) {
  const b = await backup.readBackup(await file.text());
  const mode = await ask({
    title: 'Backup se kaise wapas layein?',
    body: html`<p>File: <b>${b.shop}</b>, ${fmtDateTime(b.exportedAt)}</p>${facts(b.summary)}
      <p><b>Jodein:</b> sirf wo entries aayengi jo is phone mein nahi hain. Baaki kuch nahi badlega.</p><p><b>Badal dein:</b> poora hisaab backup jaisa ho jayega. Uske baad ki entries hat jayengi${sync.status.email ? ', cloud aur doosre phone par bhi' : ''}.</p>`,
    buttons: [{ label: 'Cancel', value: null }, { label: 'Jodein (safe)', value: 'merge', kind: 'primary' }, { label: 'Badal dein', value: 'replace', kind: 'danger' }],
  });
  if (!mode) return;
  if (mode === 'replace') {
    if (!await ask({ title: 'Abhi ka hisaab badal jayega', typeToConfirm: 'REPLACE', body: html`<p class="warn">Backup ke baad ki sab entries hat jayengi. Pehle abhi ke data ki ek backup file apne aap banegi.</p>`, buttons: [{ label: 'Cancel', value: false }, { label: 'Badal dein', value: true, kind: 'danger' }] })) return;
    await makeFile();
  }
  const n = await backup.restore(b, mode);
  toast(n ? `Ho gaya: ${n} record wapas aaye ya badle` : 'Sab kuch pehle se barabar tha'); again();
}

/* ---------- audit trail and conflicts ---------- */
const FIELD = { amount: 'Amount', cash: 'Cash', upi: 'UPI', credit: 'Udhaar', at: 'Date', note: 'Note', supplier: 'Supplier', category: 'Category', method: 'Payment', name: 'Naam', mobile: 'Mobile', customerName: 'Customer', opening: 'Opening', actual: 'Gina hua cash', expectedAtClose: 'Hona chahiye tha', type: 'Type', deleted: 'Deleted', shopName: 'Dukan', closedAt: 'Band hua' };
const MONEY = ['amount', 'cash', 'upi', 'credit', 'opening', 'actual', 'expectedAtClose'];
const show = (k, v) => (v == null || v === '' ? '(khaali)' : MONEY.includes(k) ? fmt(v) : k === 'at' || k === 'closedAt' ? fmtDateTime(v) : k === 'deleted' ? (v ? 'Haan' : 'Nahi') : String(v));
const ACTION = { edit: 'Badla', delete: 'Delete kiya', opening: 'Opening cash', close: 'Galla band', reclose: 'Closing badli', reopen: 'Galla khola', restore: 'Backup se wapas', conflict: 'Do phone par alag badlav' };
function what(a) {
  const r = a.after || a.before || {};
  if (a.entity === 'days') return fmtDay(a.refId);
  if (a.entity === 'backup') return `${r.changed} record`;
  if (a.entity === 'customers') return `Customer ${r.name}`;
  if (a.entity === 'settings') return 'Dukan ka naam';
  return [backup.TYPE_LABEL[r.type], r.supplier || r.category || r.customerName].filter(Boolean).join(' · ');
}
function changes(a) {
  const b = a.before || {}, n = a.after || {};
  if (a.action === 'delete') return html`<small>${fmt(b.amount || 0)}${b.at ? ' · ' + fmtDateTime(b.at) : ''}${b.note ? ' · ' + b.note : ''}</small>`;
  return Object.keys(FIELD).filter((k) => show(k, b[k]) !== show(k, n[k])).map((k) => html`<small>${FIELD[k]}: ${show(k, b[k])} → <b>${show(k, n[k])}</b></small>`);
}
let shown = 100;
export function renderAudit() {
  const list = store.live('audit').sort((x, y) => y.at - x.at);
  return page('Badlav ka record', list.length ? html`<section class="card">${list.slice(0, shown).map((a) => html`<div class="row audit"><span><b>${ACTION[a.action] || a.action}: ${what(a)}</b><small>${fmtDateTime(a.at)}</small>${a.entity === 'backup' ? '' : changes(a)}</span></div>`)}</section>${list.length > shown ? html`<button class="btn wide" id="more">Aur dikhayein</button>` : ''}`
    : empty('Abhi koi badlav nahi hua', 'Entry badalne ya delete karne par purani value yahan likhi jayegi.'), { backTo: '#/settings' });
}
export function mountAudit(root) { if ($('#more', root)) $('#more', root).onclick = () => { shown += 200; again(); }; }
export function renderConflicts() {
  const list = openConflicts().sort((a, b) => b.at - a.at);
  return page('Kaunsa sahi hai?', list.length ? html`<p class="hint">Ye entry do phone par alag-alag badli gayi thi. Baad wala badlav rakha gaya hai. Galat ho to doosra chunein.</p>${list.map((a) => html`<section class="card pad"><b>${what(a)}</b>${changes(a)}<p class="hint">Teer ke baayein: hataya hua. Daayein: abhi rakha hua.</p><div class="btnrow"><button class="btn small" data-keep="${a.id}">Abhi wala sahi hai</button><button class="btn small" data-swap="${a.id}">Doosra wala rakhein</button></div></section>`)}`
    : empty('Sab theek hai', 'Koi entry check karne ke liye nahi hai.'), { backTo: '#/settings' });
}
export function mountConflicts(root) {
  root.onclick = (e) => {
    const { keep, swap } = e.target.dataset || {};
    if (keep || swap) guard(e.target, async () => {
      if (swap) await store.useOtherVersion(swap);
      dismissed.add(keep || swap);
      await setMeta(store.getDb(), 'dismissed', [...dismissed]);
      toast('Ho gaya'); again();
    });
  };
}
