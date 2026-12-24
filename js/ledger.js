// ACCOUNTING RULES. Pure functions only: no screen, no database, no network.
// Nothing here is ever saved. Every balance and report is worked out fresh
// from the entries, so an edit or delete can never leave a stale total behind.
import { dayKey } from './time.js';

/* Entry (transaction) types
   sale        total = cash + upi + credit      credit part = udhaar
   oldcredit   amount   purana baqaya copied from a paper khata: NOT a sale
   repayment   amount, method (cash | upi)
   supplier    amount, method
   expense     amount, method, category                                      */
export const TYPES = ['sale', 'oldcredit', 'repayment', 'supplier', 'expense'];

export const ZERO = Object.freeze({
  sales: 0, saleCash: 0, saleUpi: 0, saleCredit: 0, oldCredit: 0,
  repayCash: 0, repayUpi: 0, supCash: 0, supUpi: 0, expCash: 0, expUpi: 0, count: 0,
});

/** What one entry does to each running figure. */
export function effect(t) {
  const e = { count: 1 };
  const isCash = t.method === 'cash';
  switch (t.type) {
    case 'sale':
      e.sales = t.amount; e.saleCash = t.cash; e.saleUpi = t.upi; e.saleCredit = t.credit; break;
    case 'oldcredit': e.oldCredit = t.amount; break;
    case 'repayment': e[isCash ? 'repayCash' : 'repayUpi'] = t.amount; break;
    case 'supplier': e[isCash ? 'supCash' : 'supUpi'] = t.amount; break;
    case 'expense': e[isCash ? 'expCash' : 'expUpi'] = t.amount; break;
  }
  return e;
}
export function addTo(sum, e) { for (const k in e) sum[k] = (sum[k] || 0) + e[k]; return sum; }

export const cashIn = (s) => s.saleCash + s.repayCash;
export const cashOut = (s) => s.supCash + s.expCash;
/** The formula from the brief. UPI and unpaid udhaar never appear in it. */
export const expectedCash = (opening, s) =>
  opening + s.saleCash + s.repayCash - s.supCash - s.expCash;

/** Udhaar movement of one entry: + given, − repaid. */
export const creditDelta = (t) =>
  t.type === 'sale' ? t.credit : t.type === 'oldcredit' ? t.amount : t.type === 'repayment' ? -t.amount : 0;

const byTime = (a, b) => a.at - b.at || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);

/** Lowest end-of-day balance a customer ever has. Below 0 = overpaid. */
export function lowestBalance(entries) {
  const perDay = new Map();
  for (const t of entries) {
    const k = dayKey(t.at);
    perDay.set(k, (perDay.get(k) || 0) + creditDelta(t));
  }
  let bal = 0, low = 0, lowDay = null;
  for (const k of [...perDay.keys()].sort()) {
    bal += perDay.get(k);
    if (bal < low) { low = bal; lowDay = k; }
  }
  return { low, lowDay };
}

export function customerSummary(entries) {
  let given = 0, repaid = 0;
  for (const t of entries) {
    const d = creditDelta(t);
    if (d > 0) given += d; else repaid -= d;
  }
  const balance = given - repaid;
  const status = given === 0 && repaid === 0 ? 'none'
    : balance < 0 ? 'over'
    : balance === 0 ? 'paid'
    : repaid > 0 ? 'partial' : 'pending';
  return { given, repaid, balance, status };
}

/**
 * Build everything the screens need.
 * @param txns  array of live entries
 * @param days  Map dayKey -> {opening, actual, expectedAtClose, closedAt, note}
 */
export function buildLedger(txns, days) {
  const list = [...txns].sort(byTime);
  const sums = new Map();
  const custEntries = new Map();
  for (const t of list) {
    const k = dayKey(t.at);
    let s = sums.get(k);
    if (!s) sums.set(k, (s = { ...ZERO }));
    addTo(s, effect(t));
    if (t.customerId && creditDelta(t) !== 0) {
      let c = custEntries.get(t.customerId);
      if (!c) custEntries.set(t.customerId, (c = []));
      c.push(t);
    }
  }

  const keys = [...new Set([...sums.keys(), ...days.keys()])].sort();
  const views = new Map();
  const carries = [];                 // what each day hands to the next one
  let carry = null;
  for (const k of keys) {
    const v = makeDay(k, sums.get(k), days.get(k), carry);
    views.set(k, v);
    if (v.actual != null) carry = { amount: v.actual, src: 'closing', from: k };
    else if (v.openingSrc !== 'none') carry = { amount: v.expected, src: 'estimate', from: k };
    carries.push([k, carry]);
  }

  /** Any day, including one with no entries yet. */
  function day(k) {
    if (views.has(k)) return views.get(k);
    let c = null;
    for (const [ck, cv] of carries) { if (ck < k) c = cv; else break; }
    return makeDay(k, null, null, c);
  }

  const customers = new Map();
  let outstanding = 0;
  for (const [id, entries] of custEntries) {
    const c = { ...customerSummary(entries), entries };
    customers.set(id, c);
    if (c.balance > 0) outstanding += c.balance;
  }
  return { list, days: views, dayKeys: keys, day, customers, outstanding };
}

function makeDay(key, sum, rec, carry) {
  const s = sum || { ...ZERO };
  const entered = rec?.opening != null;
  const opening = entered ? rec.opening : carry ? carry.amount : 0;
  const expected = expectedCash(opening, s);
  const actual = rec?.actual ?? null;
  return {
    key, ...s, opening,
    openingSrc: entered ? 'entered' : carry ? carry.src : 'none',
    suggested: carry,                 // {amount, src, from} or null
    cashIn: cashIn(s), cashOut: cashOut(s), expected, actual,
    diff: actual == null ? null : actual - expected,
    closed: actual != null,
    closedAt: rec?.closedAt ?? null, note: rec?.note || '',
    // Figures moved after the galla was closed: say so, never hide it.
    changedSinceClose: actual != null && rec.expectedAtClose != null && rec.expectedAtClose !== expected,
    expectedAtClose: rec?.expectedAtClose ?? null,
  };
}

/** Totals for any date range (inclusive day keys). */
export function periodReport(ledger, from, to) {
  const total = { ...ZERO };
  const days = [];
  for (const k of ledger.dayKeys) {
    if (k < from || k > to) continue;
    const v = ledger.days.get(k);
    days.push(v);
    for (const f in ZERO) total[f] += v[f];
  }
  const lastClosed = days.findLast((d) => d.closed) || null;
  // Customer by customer, so one customer's overpayment never hides another's debt.
  let outstandingAtEnd = 0;
  for (const c of ledger.customers.values()) {
    let b = 0;
    for (const t of c.entries) if (dayKey(t.at) <= to) b += creditDelta(t);
    if (b > 0) outstandingAtEnd += b;
  }
  const group = (type, name) => {
    const m = new Map();
    for (const t of ledger.list) {
      const k = dayKey(t.at);
      if (t.type !== type || k < from || k > to) continue;
      const g = m.get(name(t)) || { name: name(t), cash: 0, upi: 0, total: 0, count: 0 };
      g[t.method] += t.amount; g.total += t.amount; g.count++;
      m.set(name(t), g);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  };
  return {
    from, to, total, days, lastClosed, outstandingAtEnd,
    cashIn: cashIn(total), cashOut: cashOut(total),
    categories: group('expense', (t) => t.category),
    suppliers: group('supplier', (t) => t.supplier),
  };
}

/** Problems with an entry in simple language. Empty array = OK. */
export function validateTxn(t, now = Date.now()) {
  const errs = [];
  const whole = (n) => Number.isSafeInteger(n) && n >= 0;
  if (!TYPES.includes(t.type)) return ['Entry ka type galat hai.'];
  if (!whole(t.amount) || t.amount === 0) errs.push('Sahi amount likhein (₹0 se zyada).');
  if (!Number.isFinite(t.at)) errs.push('Date aur time sahi chunein.');
  else if (t.at > now + 5 * 60 * 1000) errs.push('Aage ki (future) date nahi chalegi.');
  if (t.type === 'sale') {
    if (![t.cash, t.upi, t.credit].every(whole)) errs.push('Cash / UPI / Udhaar amount sahi likhein.');
    else if (t.cash + t.upi + t.credit !== t.amount)
      errs.push('Cash + UPI + Udhaar ka jod total ke barabar hona chahiye.');
    if (t.credit > 0 && !t.customerId) errs.push('Udhaar ke liye customer ka naam zaroori hai.');
  } else if (t.type === 'oldcredit') {
    if (!t.customerId) errs.push('Customer ka naam zaroori hai.');
  } else {
    if (t.method !== 'cash' && t.method !== 'upi') errs.push('Cash ya UPI chunein.');
    if (t.type === 'repayment' && !t.customerId) errs.push('Customer chunein.');
    if (t.type === 'supplier' && !t.supplier?.trim()) errs.push('Supplier ka naam likhein.');
    if (t.type === 'expense' && !t.category?.trim()) errs.push('Kharche ki category chunein.');
  }
  return errs;
}
