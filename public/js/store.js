// The one place that changes data. Every change goes:
//   validate -> save to IndexedDB (record + audit + outbox, together) -> update screen
// The cloud is never involved here; sync.js later empties the outbox.
import { openDb, write, wrap, getAll, getMeta, setMeta, ENTITIES } from './db.js';
import { buildLedger, validateTxn, lowestBalance, creditDelta } from './ledger.js';
import { dayKey, fmtDay } from './time.js';
import { fmt, MAX_PAISE } from './money.js';

export class UserError extends Error {
  constructor(message, code, extra) { super(message); this.name = 'UserError'; this.code = code; Object.assign(this, extra); }
}
export const newId = () => crypto.randomUUID();
export const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ');
export const nameKey = (s) => normName(s).toLocaleLowerCase('en-IN');

let db, deviceId;
const data = Object.fromEntries(ENTITIES.map((e) => [e, new Map()])); // includes deleted ones
let ledgerCache = null;
let pending = 0;
const listeners = new Set();
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('xyz-galla') : null;

export const getDb = () => db;
export const getDeviceId = () => deviceId;
export const pendingCount = () => pending;
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
/** source: 'local' (this screen), 'sync' or 'tab' */
function changed(source) { ledgerCache = null; for (const fn of listeners) fn(source); }

export async function init() {
  db = await openDb();
  deviceId = await getMeta(db, 'deviceId');
  if (!deviceId) { deviceId = newId(); await setMeta(db, 'deviceId', deviceId); }
  await loadAll();
  if (channel) channel.onmessage = async () => { await loadAll(); changed('tab'); };
}
async function loadAll() {
  for (const e of ENTITIES) data[e] = new Map((await getAll(db, e)).map((r) => [r.id, r]));
  await refreshPending();
  ledgerCache = null;
}
export async function refreshPending() {
  pending = await wrap(db.transaction('outbox').objectStore('outbox').count());
}
/** Called by sync.js after it has written records into IndexedDB. */
export async function absorb(items) {
  for (const { entity, rec } of items) data[entity].set(rec.id, rec);
  await refreshPending();
  changed('sync');
  channel?.postMessage('changed');
}

/* ---------- reading ---------- */
export const live = (entity) => [...data[entity].values()].filter((r) => !r.deleted);
export const get = (entity, id) => { const r = data[entity].get(id); return r && !r.deleted ? r : null; };
export const raw = (entity) => data[entity];
export function ledger() {
  return (ledgerCache ??= buildLedger(live('txns'), new Map(live('days').map((d) => [d.id, d]))));
}
export const shopName = () => get('settings', 'shop')?.shopName || 'XYZ STORE';
/** A customer deleted on one phone may still have entries from another phone:
 *  keep showing such a customer, otherwise that udhaar would vanish from the list. */
export const getCustomer = (id) =>
  get('customers', id) || (ledger().customers.has(id) ? data.customers.get(id) || { id, name: '(naam nahi mila)' } : null);
export function customers() {
  const all = new Map(live('customers').map((c) => [c.id, c]));
  for (const id of ledger().customers.keys()) if (!all.has(id)) all.set(id, getCustomer(id));
  return [...all.values()];
}
export const customerName = (t) => getCustomer(t.customerId)?.name || get('customers', t.customerId)?.name || t.customerName || '';
export const findCustomers = (name) => customers().filter((c) => nameKey(c.name) === nameKey(name));

/* ---------- writing ---------- */
const ENVELOPE = ['rev', 'mut', 'dev', 'updatedAt'];
export function content(rec) {
  const out = {};
  for (const k of Object.keys(rec).sort())
    if (!ENVELOPE.includes(k) && k !== 'serverAt' && rec[k] !== undefined) out[k] = rec[k];
  return out;
}
export const sameContent = (a, b) => JSON.stringify(content(a)) === JSON.stringify(content(b));

/** Fields every synced record carries.
 *  rev = last cloud revision this phone knows, mut = unique id of this very change. */
function stamp(rec, prev) {
  const now = Date.now();
  const out = {
    ...rec, createdAt: prev?.createdAt ?? rec.createdAt ?? now, deleted: !!rec.deleted,
    rev: prev?.rev || 0, mut: newId(), dev: deviceId,
    updatedAt: Math.max(now, (prev?.updatedAt || 0) + 1),
  };
  for (const k in out) if (out[k] === undefined) delete out[k];
  return out;
}

/** changes: [{entity, rec}], audits: [{action, entity, refId, label, before, after}] */
export async function commit(changes, audits = []) {
  const all = [
    ...changes,
    ...audits.map((a) => ({ entity: 'audit', rec: { id: newId(), at: Date.now(), ...a } })),
  ];
  const stores = [...new Set(all.map((c) => c.entity)), 'outbox'];
  let saved;
  try {
    saved = await write(db, stores, async (s) => {
      const out = [];
      for (const { entity, rec } of all) {
        const prev = await wrap(s(entity).get(rec.id)); // freshest rev, sync may have moved it
        const stamped = stamp(rec, prev);
        s(entity).put(stamped);
        s('outbox').put({ key: `${entity}/${rec.id}`, entity, id: rec.id });
        out.push({ entity, rec: stamped });
      }
      return out;
    });
  } catch (err) {
    if (err?.name === 'QuotaExceededError')
      throw new UserError('Phone ki storage bhar gayi hai. Jagah khali karein, entry save NAHI hui.');
    throw err;
  }
  for (const { entity, rec } of saved) data[entity].set(rec.id, rec);
  await refreshPending();
  changed('local');
  channel?.postMessage('changed');
  return saved;
}

/** Stop any change that would push a customer's udhaar below zero. */
function checkCredit(before, after) {
  const ids = new Set([before?.customerId, after?.customerId].filter(Boolean));
  for (const id of ids) {
    const old = (ledger().customers.get(id)?.entries || []);
    const next = old.filter((t) => t.id !== before?.id);
    if (after?.customerId === id && creditDelta(after) !== 0) next.push(after);
    const was = lowestBalance(old).low;
    const { low, lowDay } = lowestBalance(next);
    if (low >= 0 || low >= was) continue; // fine, or already broken by a sync and not made worse
    const bal = next.reduce((n, t) => n + creditDelta(t), 0);
    const name = getCustomer(id)?.name || 'Customer';
    if (after?.type === 'repayment' && after.customerId === id) {
      const max = Math.max(0, after.amount + low);
      throw new UserError(
        bal < 0
          ? `${name} ka baqaya sirf ${fmt(max)} hai, aap ${fmt(after.amount)} jama kar rahe hain.`
          : `${fmtDay(lowDay)} ko ${name} ka baqaya itna nahi tha. Us din zyada se zyada ${fmt(max)} jama ho sakta hai.`,
        'OVERPAY', { max });
    }
    throw new UserError(
      `Ye badlav nahi ho sakta: ${name} ka baqaya ${fmt(low)} (minus) ho jayega kyunki repayment pehle se darj hai. Pehle repayment entry theek karein.`,
      'NEGATIVE');
  }
}

/**
 * Save a new or edited entry. `t.id` is made when the form opens, so pressing
 * Save twice can never create two entries.
 * `customer` = {id} of an existing customer or {name, mobile} for a new one.
 */
export async function saveTxn(t, { newCustomer } = {}) {
  const prev = data.txns.get(t.id);
  if (prev && !t.mut) return prev; // second tap on Save of a new form
  if (prev && prev.mut !== t.mut)
    throw new UserError('Ye entry abhi doosri jagah se badal gayi. Wapas jaakar dobara kholein.', 'STALE');
  const errs = validateTxn(t);
  if (errs.length) throw new UserError(errs[0], 'INVALID');
  if (t.type === 'repayment' || t.credit > 0 || t.type === 'oldcredit') {
    if (!newCustomer && !getCustomer(t.customerId))
      throw new UserError('Ye customer ab maujood nahi hai.', 'INVALID');
  }
  checkCredit(prev, t);
  const changes = [{ entity: 'txns', rec: t }];
  if (newCustomer) {
    validateCustomer(newCustomer);
    changes.unshift({ entity: 'customers', rec: newCustomer });
  }
  if (prev && sameContent(prev, { ...t, createdAt: prev.createdAt, deleted: false })) return prev;
  await commit(changes, prev ? [{ action: 'edit', entity: 'txns', refId: t.id, before: content(prev), after: content(t) }] : []);
  return get('txns', t.id);
}

export async function deleteTxn(id) {
  const prev = get('txns', id);
  if (!prev) return;
  checkCredit(prev, null);
  await commit([{ entity: 'txns', rec: { ...prev, deleted: true } }],
    [{ action: 'delete', entity: 'txns', refId: id, before: content(prev), after: null }]);
}

function validateCustomer(c) {
  if (!normName(c.name)) throw new UserError('Customer ka naam likhein.', 'INVALID');
  if (c.mobile && !/^[6-9]\d{9}$/.test(c.mobile)) throw new UserError('Mobile number 10 ank ka hona chahiye.', 'INVALID');
  if (findCustomers(c.name).some((x) => x.id !== c.id))
    throw new UserError(`"${normName(c.name)}" naam pehle se hai. Alag pehchaan likhein, jaise "${normName(c.name)} (gali 3)".`, 'DUPLICATE');
}
export async function saveCustomer(c) {
  const prev = getCustomer(c.id);
  c = { ...c, name: normName(c.name), deleted: false };
  validateCustomer(c);
  if (prev && sameContent(prev, c)) return;
  await commit([{ entity: 'customers', rec: c }],
    prev ? [{ action: 'edit', entity: 'customers', refId: c.id, before: content(prev), after: content(c) }] : []);
}
export async function deleteCustomer(id) {
  const prev = get('customers', id);
  if (live('txns').some((t) => t.customerId === id))
    throw new UserError('Is customer ki entries maujood hain, isliye delete nahi ho sakta. Pehle entries delete karein.');
  await commit([{ entity: 'customers', rec: { ...prev, deleted: true } }],
    [{ action: 'delete', entity: 'customers', refId: id, before: content(prev), after: null }]);
}

const okMoney = (n) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_PAISE;
const emptyDay = (key) => ({ id: key, opening: null, actual: null, expectedAtClose: null, closedAt: null, note: '' });
async function saveDay(key, patch, action) {
  const prev = get('days', key);
  const rec = { ...(prev || { ...emptyDay(key), createdAt: data.days.get(key)?.createdAt }), ...patch };
  await commit([{ entity: 'days', rec }],
    [{ action, entity: 'days', refId: key, before: prev ? content(prev) : null, after: content(rec) }]);
}
export async function saveOpening(key, opening) {
  // null = forget the typed figure and go back to the previous day's closing
  if (opening !== null && !okMoney(opening)) throw new UserError('Opening cash sahi likhein.');
  if (key > dayKey()) throw new UserError('Aage ki date nahi chalegi.');
  if (get('days', key)?.opening === opening) return;
  await saveDay(key, { opening }, 'opening');
}
/** Closing also freezes the opening figure, so later edits elsewhere cannot shift it quietly. */
export async function closeDay(key, { opening, actual, note }) {
  if (!okMoney(opening)) throw new UserError('Opening cash sahi likhein.');
  if (!okMoney(actual)) throw new UserError('Gina hua cash sahi likhein.');
  if (key > dayKey()) throw new UserError('Aage ki date ka galla band nahi ho sakta.');
  const v = ledger().day(key);
  const expected = opening + v.cashIn - v.cashOut;
  await saveDay(key, { opening, actual, note: note || '', expectedAtClose: expected, closedAt: Date.now() },
    v.closed ? 'reclose' : 'close');
}
export const reopenDay = (key) =>
  saveDay(key, { actual: null, expectedAtClose: null, closedAt: null, note: '' }, 'reopen');

export async function saveShop(name) {
  name = normName(name);
  if (!name) throw new UserError('Dukan ka naam likhein.');
  await commit([{ entity: 'settings', rec: { ...(get('settings', 'shop') || { id: 'shop' }), shopName: name } }]);
}

/** Put back the version that lost a sync conflict. */
export async function useOtherVersion(auditId) {
  const a = get('audit', auditId);
  const other = a.before;
  const cur = data[a.entity].get(a.refId);
  if (a.entity === 'txns') checkCredit(cur.deleted ? null : cur, other.deleted ? null : other);
  await commit([{ entity: a.entity, rec: { ...other } }],
    [{ action: 'edit', entity: a.entity, refId: a.refId, before: content(cur), after: content(other) }]);
}

/** Put every record back in the outbox (used if the cloud copy was erased or replaced). */
export async function requeueAll() {
  await write(db, ['outbox'], (s) => {
    for (const entity of ENTITIES) for (const id of data[entity].keys()) s('outbox').put({ key: `${entity}/${id}`, entity, id });
  });
  await refreshPending();
  changed('local');
}

/** Wipe this phone only. */
export async function wipeLocal() {
  await write(db, [...ENTITIES, 'outbox', 'meta'], (s) => {
    for (const e of [...ENTITIES, 'outbox', 'meta']) s(e).clear();
    s('meta').put({ key: 'deviceId', value: deviceId });
  });
  await loadAll();
  changed('local');
  channel?.postMessage('changed');
}
