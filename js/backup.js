// Manual JSON backup / restore and CSV export.
import { ENTITIES, openDb, write, wrap, getAll } from './db.js';
import * as store from './store.js';
import { buildLedger, validateTxn } from './ledger.js';
import { dayKey, fmtDateTime, fmtDay, toInput } from './time.js';
import { plain } from './money.js';

const FORMAT = 'xyz-galla-backup', VERSION = 1;

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function summarise(data) {
  const l = buildLedger(data.txns, new Map(data.days.map((d) => [d.id, d])));
  return {
    entries: data.txns.length, customers: data.customers.length, days: data.days.length,
    first: l.list[0]?.at ?? null, last: l.list.at(-1)?.at ?? null,
    outstanding: l.outstanding,
    sales: l.list.reduce((n, t) => n + (t.type === 'sale' ? t.amount : 0), 0),
  };
}

export async function makeBackup() {
  const data = Object.fromEntries(ENTITIES.map((e) => [e, store.live(e)]));
  const checksum = await sha256(JSON.stringify(data));
  return JSON.stringify({ format: FORMAT, version: VERSION, shop: store.shopName(), exportedAt: Date.now(), checksum, data });
}

/** Read and fully check a backup BEFORE anything is changed. */
export async function readBackup(text) {
  const bad = (why) => { throw new store.UserError(`Ye backup file istemal nahi ho sakti: ${why}`); };
  let b;
  try { b = JSON.parse(text); } catch { bad('file kharab ya adhoori hai.'); }
  if (b?.format !== FORMAT) bad('ye is app ki backup file nahi hai.');
  if (b.version > VERSION) bad('ye naye version ki hai, pehle app update karein.');
  if (!ENTITIES.every((e) => Array.isArray(b.data?.[e]))) bad('data adhoora hai.');
  if (await sha256(JSON.stringify(b.data)) !== b.checksum) bad('file mein badlav hua hai (checksum galat).');
  for (const e of ENTITIES) for (const r of b.data[e]) if (typeof r?.id !== 'string') bad('kuch record galat hain.');
  const wrong = b.data.txns.filter((t) => validateTxn(t).length).length;
  if (wrong) bad(`${wrong} entries galat hain.`);
  return { exportedAt: b.exportedAt, shop: b.shop, data: b.data, summary: summarise(b.data) };
}

/**
 * mode 'merge'  : only add records this phone has never seen. Changes nothing existing.
 * mode 'replace': make the book exactly like the backup. Entries made after it are marked deleted.
 * Runs as one all-or-nothing save, and syncs like any other change.
 */
export async function restore(backup, mode) {
  const changes = [];
  for (const entity of ENTITIES) {
    const raw = store.raw(entity);
    const inBackup = new Set();
    for (const rec of backup.data[entity]) {
      inBackup.add(rec.id);
      const cur = raw.get(rec.id);
      if (!cur) changes.push({ entity, rec });
      else if (mode === 'replace' && entity !== 'audit' && !store.sameContent(cur, rec)) changes.push({ entity, rec });
    }
    if (mode === 'replace' && entity !== 'audit')
      for (const cur of raw.values())
        if (!cur.deleted && !inBackup.has(cur.id)) changes.push({ entity, rec: { ...cur, deleted: true } });
  }
  if (changes.length)
    await store.commit(changes, [{ action: 'restore', entity: 'backup', refId: String(backup.exportedAt), before: null, after: { mode, changed: changes.length } }]);
  return changes.length;
}

/** Practice run: backup -> check -> restore into a temporary database -> compare -> delete it. */
export async function testBackup() {
  const text = await makeBackup();
  const b = await readBackup(text);
  const name = 'xyz-galla-test-' + Date.now();
  const db = await openDb(name);
  try {
    await write(db, ENTITIES, (s) => { for (const e of ENTITIES) for (const r of b.data[e]) s(e).put(r); });
    const back = Object.fromEntries(await Promise.all(ENTITIES.map(async (e) => [e, await getAll(db, e)])));
    const sort = (list) => list.map((r) => JSON.stringify(store.content(r))).sort().join('\n');
    for (const e of ENTITIES)
      if (sort(back[e]) !== sort(store.live(e))) throw new store.UserError(`Backup test FAIL: ${e} match nahi hua.`);
    return summarise(back);
  } finally {
    db.close();
    await wrap(indexedDB.deleteDatabase(name));
  }
}

/* ---------- CSV ---------- */
/** Text starting with = + - @ would run as a formula in Excel, so it gets a leading '. */
export function csv(rows) {
  const cell = (v) => {
    if (v == null) return '';
    if (typeof v === 'number') return String(v);
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
const rs = (p) => (p == null ? '' : Number(plain(p)));

export const TYPE_LABEL = { sale: 'Sale', oldcredit: 'Old udhaar balance', repayment: 'Udhaar repayment', supplier: 'Supplier payment', expense: 'Expense', opening: 'Opening cash', closing: 'Closing cash' };

export function txnsCsv(list) {
  return csv([
    ['Date', 'Time', 'Type', 'Party / Category', 'Total', 'Cash in', 'Cash out', 'UPI in', 'UPI out', 'Udhaar given', 'Udhaar repaid', 'Notes', 'ID'],
    ...list.map((t) => {
      const out = t.type === 'supplier' || t.type === 'expense';
      const cash = t.type === 'sale' ? t.cash : t.method === 'cash' ? t.amount : 0;
      const upi = t.type === 'sale' ? t.upi : t.method === 'upi' ? t.amount : 0;
      return [dayKey(t.at), toInput(t.at).slice(11), TYPE_LABEL[t.type],
        t.supplier || t.category || store.customerName(t), rs(t.amount),
        rs(out ? 0 : cash), rs(out ? cash : 0), rs(out ? 0 : upi), rs(out ? upi : 0),
        rs(t.type === 'sale' ? t.credit : t.type === 'oldcredit' ? t.amount : 0),
        rs(t.type === 'repayment' ? t.amount : 0), t.note || '', t.id];
    }),
  ]);
}
export function reportCsv(r) {
  const t = r.total;
  return csv([
    [store.shopName(), 'Report', `${fmtDay(r.from)} to ${fmtDay(r.to)}`],
    ['Note', 'Sales, cash flow and profit are different. This report does not calculate profit.'],
    [],
    ['Total sales', rs(t.sales)], ['Cash sales', rs(t.saleCash)], ['UPI sales', rs(t.saleUpi)],
    ['Credit sales (udhaar given)', rs(t.saleCredit)], ['Old udhaar balance added (not a sale)', rs(t.oldCredit)],
    ['Udhaar repaid - cash', rs(t.repayCash)], ['Udhaar repaid - UPI', rs(t.repayUpi)],
    ['Supplier payments - cash', rs(t.supCash)], ['Supplier payments - UPI', rs(t.supUpi)],
    ['Other expenses - cash', rs(t.expCash)], ['Other expenses - UPI', rs(t.expUpi)],
    ['Total cash received', rs(r.cashIn)], ['Total cash paid', rs(r.cashOut)],
    ['Last recorded closing cash', rs(r.lastClosed?.actual), r.lastClosed?.key || 'none'],
    ['Outstanding udhaar at end', rs(r.outstandingAtEnd)], ['Number of transactions', t.count],
    [],
    ['Date', 'Opening cash', 'Sales', 'Cash sales', 'UPI sales', 'Udhaar given', 'Udhaar repaid cash', 'Udhaar repaid UPI', 'Supplier cash', 'Supplier UPI', 'Expense cash', 'Expense UPI', 'Expected closing', 'Actual closing', 'Difference', 'Changed after closing', 'Transactions', 'Closing note'],
    ...r.days.map((d) => [d.key, d.openingSrc === 'none' ? '' : rs(d.opening), rs(d.sales), rs(d.saleCash), rs(d.saleUpi), rs(d.saleCredit), rs(d.repayCash), rs(d.repayUpi), rs(d.supCash), rs(d.supUpi), rs(d.expCash), rs(d.expUpi), rs(d.expected), rs(d.actual), rs(d.diff), d.changedSinceClose ? 'Yes' : '', d.count, d.note]),
    [], ['Expense category', 'Cash', 'UPI', 'Total'], ...r.categories.map((c) => [c.name, rs(c.cash), rs(c.upi), rs(c.total)]),
    [], ['Supplier', 'Cash', 'UPI', 'Total'], ...r.suppliers.map((c) => [c.name, rs(c.cash), rs(c.upi), rs(c.total)]),
  ]);
}
export function udhaarCsv() {
  const l = store.ledger();
  return csv([
    ['Customer', 'Mobile', 'Udhaar given', 'Repaid', 'Outstanding', 'Status', 'Last entry', 'Note'],
    ...store.customers().sort((a, b) => a.name.localeCompare(b.name)).map((c) => {
      const s = l.customers.get(c.id) || { given: 0, repaid: 0, balance: 0, status: 'none', entries: [] };
      const label = { none: 'No udhaar', pending: 'Pending', partial: 'Partially paid', paid: 'Fully paid', over: 'Overpaid - check' }[s.status];
      return [c.name, c.mobile || '', rs(s.given), rs(s.repaid), rs(s.balance), label, s.entries.length ? fmtDateTime(s.entries.at(-1).at) : '', c.note || ''];
    }),
  ]);
}

export function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
export async function downloadBackup() {
  const d = toInput(Date.now()).replace(/[-:]/g, '').replace('T', '-');
  const file = `galla-backup-${d}.json`;
  download(file, await makeBackup(), 'application/json');
  return file;
}
