// Start-up, screen routing and install/update handling.
import { $, page, toast, back, empty } from './ui.js';
import * as store from './store.js';
import * as sync from './sync.js';
import * as forms from './screens/forms.js';
import * as home from './screens/home.js';
import * as calc from './screens/calc.js';
import * as txns from './screens/txns.js';
import * as udhaar from './screens/udhaar.js';
import * as galla from './screens/galla.js';
import * as reports from './screens/reports.js';
import * as settings from './screens/settings.js';
import { dayKey } from './time.js';

const rows = (root) => { const r = $('#rows', root); if (r) txns.mountRows(r); };
const EDIT_AS = { sale: 'sale', oldcredit: 'udhaar', repayment: 'repay', supplier: 'supplier', expense: 'expense' };

// form: true -> never redrawn behind the owner's back while they are typing
const ROUTES = {
  home: { tab: 'home', render: () => home.render(), mount: home.mount, update: home.update },
  txns: { tab: 'txns', render: txns.render, mount: txns.mount },
  udhaar: { tab: 'udhaar', render: udhaar.render, mount: udhaar.mount },
  reports: { tab: 'reports', render: reports.render, mount: reports.mount },
  settings: { tab: 'settings', render: settings.render, mount: settings.mount, form: true },
  calc: { form: true, render: calc.render, mount: calc.mount },
  add: { form: true, render: (k) => forms.render(k), mount: (root, k, cid, amount) => forms.mount(root, k, null, { customerId: cid, amount }) },
  edit: { form: true,
    render: (id) => { const t = store.get('txns', id); return t ? forms.render(EDIT_AS[t.type], t) : page('Entry', empty('Entry nahi mili', 'Shayad delete ho gayi hai.'), { backTo: '#/txns' }); },
    mount: (root, id) => { const t = store.get('txns', id); if (t) forms.mount(root, EDIT_AS[t.type], t); } },
  customer: { tab: 'udhaar', render: udhaar.renderCustomer, mount: rows },
  'customer-edit': { form: true, render: udhaar.renderEdit, mount: udhaar.mountEdit },
  suppliers: { tab: 'txns', render: txns.renderSuppliers, mount: txns.mountSuppliers },
  supplier: { tab: 'txns', render: txns.renderSupplier, mount: rows },
  galla: { form: true, render: galla.render, mount: galla.mount },
  closings: { render: galla.renderClosings },
  audit: { tab: 'settings', render: settings.renderAudit, mount: settings.mountAudit },
  conflicts: { tab: 'settings', render: settings.renderConflicts, mount: settings.mountConflicts },
};

let current = null, drawnDay = '';
function parse() {
  const [name, ...args] = location.hash.replace(/^#\//, '').split('/');
  const route = ROUTES[name];
  if (!route || (name === 'add' && !['sale', 'udhaar', 'repay', 'supplier', 'expense'].includes(args[0]))) return { name: 'home', route: ROUTES.home, args: [] };
  return { name, route, args: args.map(decodeURIComponent) };
}
function draw(keepScroll) {
  const y = scrollY;
  current = parse();
  drawnDay = dayKey();
  const root = document.createElement('div'); // fresh node: no listeners left from the last screen
  root.id = 'screen';
  root.innerHTML = current.route.render(...current.args);
  $('#screen').replaceWith(root);
  current.route.mount?.(root, ...current.args);
  $('#nav').hidden = !!current.route.form && current.name !== 'settings';
  for (const a of $('#nav').children) { if (a.dataset.tab === current.route.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  pill();
  scrollTo(0, keepScroll ? y : 0);
}
function pill() {
  const p = $('#syncpill'); if (!p) return;
  const [text, cls] = settings.SYNC[sync.status.state], n = store.pendingCount();
  p.className = `pill ${settings.openConflicts().length ? 'bad' : cls}`;
  p.textContent = settings.openConflicts().length ? 'Check karein' : sync.status.state === 'pending' && n ? `${text} (${n})` : text;
}
/** Data changed: redraw lists, but never a form or a search box in use. */
function refresh(source) {
  pill();
  if (current.route.update) { current.route.update($('#screen')); return; }
  const typing = document.activeElement?.matches?.('input, select') || document.querySelector('dialog');
  if (source === 'local') { if (!current.route.form) draw(true); }
  else if (!current.route.form && !typing) draw(true);
}

document.addEventListener('rerender', () => draw(true));
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-back]');
  if (b) back(b.dataset.back);
});
// Count how deep we are, so "back" never leaves the app by accident.
let depth = 0;
history.replaceState({ depth }, '');
addEventListener('hashchange', () => {
  if (history.state?.depth == null) history.replaceState({ depth: depth + 1 }, '');
  depth = history.state.depth;
  draw();
});
document.addEventListener('visibilitychange', () => { // opened next morning: move on to the new day
  if (document.visibilityState === 'visible' && current && drawnDay !== dayKey() && !current.route.form) draw(true);
});
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); settings.install.event = e; if (current?.name === 'settings') draw(true); });

async function start() {
  try { await store.init(); }
  catch (e) {
    console.error(e);
    $('#screen').innerHTML = page('Galla', empty('Data nahi khul paya', `${e.message || e}. App ke doosre tab band karke dobara kholein. Private / Incognito window mein data save nahi hota.`));
    return;
  }
  await settings.loadLocal();
  draw();
  store.subscribe(refresh);
  sync.onStatus(() => { pill(); if (current.name === 'settings') settings.refreshCloud($('#screen')); });
  navigator.storage?.persist?.().then(settings.loadLocal).catch(() => {});
  sync.initSync().catch((e) => { console.warn(e); toast('Cloud load nahi hua. Data phone mein save ho raha hai.', 'bad'); });
}

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    const offer = () => reg.waiting && had && toast('App ka naya version aaya hai', 'ok', { label: 'Update', run: () => reg.waiting?.postMessage('activate') });
    offer();
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => w.state === 'installed' && offer()); });
  }).catch((e) => console.warn('Service worker', e));
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
}
start();
