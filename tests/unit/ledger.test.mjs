import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLedger, periodReport, validateTxn, lowestBalance } from '../../public/js/ledger.js';
import { parseRupees, fmt, plain, calc } from '../../public/js/money.js';
import { dayKey, dayStart, fromInput, toInput, monthRange, fmtDay, fmtTime } from '../../public/js/time.js';

const D = '2026-05-10', at = (day = D, h = 12) => dayStart(day) + h * 3600e3;
let n = 0;
const base = (o) => ({ id: `t${++n}`, at: at(), createdAt: n, note: '', ...o });
const sale = (cash, upi = 0, credit = 0, o = {}) => base({ type: 'sale', amount: (cash + upi + credit) * 100, cash: cash * 100, upi: upi * 100, credit: credit * 100, ...(credit ? { customerId: 'c1' } : {}), ...o });
const pay = (type, rs, method, o = {}) => base({ type, amount: rs * 100, method, ...o });
const day = (txns, days = {}, k = D) => buildLedger(txns, new Map(Object.entries(days))).day(k);
const open1000 = { [D]: { id: D, opening: 100000 } };
const owes = sale(0, 0, 1000);

test('1. ₹500 cash sale: drawer +500', () => assert.equal(day([sale(500)], open1000).expected, 150000));
test('2. ₹500 UPI sale: drawer unchanged', () => { const d = day([sale(0, 500)], open1000); assert.equal(d.expected, 100000); assert.equal(d.sales, 50000); });
test('3. ₹500 udhaar sale: counts as sale, not cash', () => { const d = day([sale(0, 0, 500)], open1000); assert.equal(d.sales, 50000); assert.equal(d.expected, 100000); });
test('4. ₹300 cash repayment: drawer +300, udhaar −300', () => {
  const l = buildLedger([owes, pay('repayment', 300, 'cash', { customerId: 'c1' })], new Map(Object.entries(open1000)));
  assert.equal(l.day(D).expected, 130000); assert.equal(l.outstanding, 70000); assert.equal(l.customers.get('c1').status, 'partial');
  assert.equal(l.day(D).sales, 100000, 'repayment is not a sale');
});
test('5. ₹300 UPI repayment: udhaar −300, drawer unchanged', () => {
  const l = buildLedger([owes, pay('repayment', 300, 'upi', { customerId: 'c1' })], new Map(Object.entries(open1000)));
  assert.equal(l.day(D).expected, 100000); assert.equal(l.outstanding, 70000);
});
test('6. ₹1,000 cash supplier payment: drawer −1000', () => assert.equal(day([pay('supplier', 1000, 'cash', { supplier: 'A' })], open1000).expected, 0));
test('7. ₹1,000 UPI supplier payment: drawer unchanged', () => assert.equal(day([pay('supplier', 1000, 'upi', { supplier: 'A' })], open1000).expected, 100000));
test('8. ₹200 cash expense −200, UPI expense unchanged', () => {
  assert.equal(day([pay('expense', 200, 'cash', { category: 'Tea' })], open1000).expected, 80000);
  assert.equal(day([pay('expense', 200, 'upi', { category: 'Tea' })], open1000).expected, 100000);
});
test('10. split parts must equal the total', () => {
  assert.deepEqual(validateTxn(sale(200, 0, 300)), []);
  assert.equal(validateTxn({ ...sale(200, 100), amount: 30001 }).length, 1);
  assert.equal(validateTxn({ ...sale(200, 0, 300), customerId: undefined }).length, 1);
});
test('split sale: each part goes to its own place', () => {
  const d = day([sale(200, 100, 300)], open1000);
  assert.deepEqual([d.sales, d.saleCash, d.saleUpi, d.saleCredit, d.expected], [60000, 20000, 10000, 30000, 120000]);
});
test('old balance from the paper khata: udhaar yes, sale no, cash no', () => {
  const l = buildLedger([base({ type: 'oldcredit', amount: 50000, customerId: 'c1' })], new Map());
  assert.equal(l.outstanding, 50000); assert.equal(l.day(D).sales, 0); assert.equal(l.day(D).expected, 0);
});
test('opening is suggested from the last actual closing', () => {
  const l = buildLedger([sale(500)], new Map([[D, { id: D, opening: 100000, actual: 145000, expectedAtClose: 150000 }]]));
  const next = l.day('2026-05-12');
  assert.equal(next.opening, 145000); assert.equal(next.openingSrc, 'closing'); assert.equal(l.day(D).diff, -5000);
});
test('an unclosed day carries its expected cash, labelled as an estimate', () => {
  const d = day([sale(500)], open1000, '2026-05-11');
  assert.equal(d.opening, 150000); assert.equal(d.openingSrc, 'estimate');
});
test('an edit after closing is flagged; the counted cash stays', () => {
  const d = day([sale(400)], { [D]: { id: D, opening: 0, actual: 50000, expectedAtClose: 50000 } });
  assert.equal(d.changedSinceClose, true); assert.equal(d.actual, 50000); assert.equal(d.diff, 10000);
});
test('month report, and udhaar outstanding at month end', () => {
  const list = [owes, sale(500, 200), pay('repayment', 400, 'cash', { customerId: 'c1', at: at('2026-06-01', 0) }), pay('expense', 50, 'cash', { category: 'Tea' }), pay('supplier', 70, 'upi', { supplier: 'A' })];
  const l = buildLedger(list, new Map());
  const may = periodReport(l, '2026-05-01', '2026-05-31'), jun = periodReport(l, '2026-06-01', '2026-06-30');
  assert.equal(may.total.sales, 170000); assert.equal(may.outstandingAtEnd, 100000); assert.equal(may.cashIn, 50000); assert.equal(may.cashOut, 5000); assert.equal(may.total.count, 4);
  assert.equal(jun.total.repayCash, 40000); assert.equal(jun.total.sales, 0); assert.equal(jun.outstandingAtEnd, 60000);
});
test('repayment dated before the udhaar is noticed', () => {
  assert.equal(lowestBalance([owes, pay('repayment', 100, 'cash', { customerId: 'c1', at: at('2026-05-01') })]).low, -10000);
});
test('one customer overpaid does not hide what another owes', () => {
  const l = buildLedger([owes, pay('repayment', 100, 'cash', { customerId: 'c2' })], new Map());
  assert.equal(l.outstanding, 100000); assert.equal(l.customers.get('c2').status, 'over');
});
test('random books: next-day carry and period totals always agree', () => {
  const txns = [];
  for (let i = 0; i < 3000; i++) {
    const o = { at: at(`2026-0${1 + (i % 6)}-${String(1 + (i * 7) % 28).padStart(2, '0')}`, i % 24) }, r = (i * 7919) % 900 + 1;
    txns.push([() => sale(r, 0, 0, o), () => sale(1, r, 0, o), () => pay('expense', r % 90 + 1, 'cash', { category: 'x', ...o }), () => pay('supplier', r, 'upi', { supplier: 's', ...o })][i % 4]());
  }
  const l = buildLedger(txns, new Map([['2026-01-01', { id: '2026-01-01', opening: 12345 }]]));
  const net = txns.reduce((s, t) => s + (t.type === 'sale' ? t.cash : t.method === 'cash' ? -t.amount : 0), 0);
  assert.equal(l.day('2026-07-01').opening, 12345 + net);
  const r = periodReport(l, '2026-01-01', '2026-12-31');
  assert.equal(r.cashIn - r.cashOut, net); assert.equal(r.total.count, 3000);
});
test('money parsing is exact', () => {
  assert.equal(parseRupees('1,250.50'), 125050); assert.equal(parseRupees('₹ 160'), 16000); assert.equal(parseRupees('.5'), 50); assert.equal(parseRupees('0.29'), 29);
  for (const bad of ['-5', '1.234', 'abc', '1e5', '9999999999', '.', '1.2.3']) assert.equal(parseRupees(bad), null, bad);
  assert.equal(fmt(12345650), '₹1,23,456.50'); assert.equal(fmt(-500), '−₹5'); assert.equal(plain(16050), '160.50');
});
test('days change at midnight in India, on any phone timezone', () => {
  assert.equal(dayKey(Date.parse('2026-05-10T18:29:59Z')), '2026-05-10'); assert.equal(dayKey(Date.parse('2026-05-10T18:30:00Z')), '2026-05-11');
  assert.equal(fromInput(toInput(at())), at()); assert.ok(Number.isNaN(fromInput('')));
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(fmtDay('2026-05-10', { weekday: true }), 'Sun, 10 May 2026'); assert.equal(fmtTime(at(D, 0)), '12:00 AM');
});
test('bad entries are refused', () => {
  assert.ok(validateTxn(sale(0)).length); assert.ok(validateTxn(sale(5, 0, 0, { at: Date.now() + 864e5 })).length);
  assert.ok(validateTxn(pay('supplier', 5, 'cash')).length); assert.ok(validateTxn(pay('expense', 5, 'card', { category: 'x' })).length); assert.ok(validateTxn({ type: 'zzz' }).length);
});
test('calculator', () => {
  for (const [e, v] of [['', 0], ['160', 16000], ['45+30×2', 10500], ['0.1+0.2', 30], ['0.250×60', 1500], ['100÷3', 3333], ['1.005×1', 101], ['50−80', -3000], ['20+', 2000], ['10−2×3+1', 500], ['5÷0', null]]) assert.equal(calc(e), v, e);
});
