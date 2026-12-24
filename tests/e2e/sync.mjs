// Two phones, one account, real Firestore rules (in the local Firebase emulators).
// Run: npm run test:sync   (needs Java and Playwright)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from '../../tools/serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const server = await serve(5181, { emulator: true });
const browser = await chromium.launch();
const phone = async () => {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => console.log('page error', e.message));
  await p.goto('http://localhost:5181/#/settings'); await p.waitForSelector('#login'); return p;
};
const login = async (p, email, how) => {
  await p.waitForSelector('#login'); await p.fill('[name=email]', email); await p.fill('[name=pw]', 'secret-123'); await p.click(`#login button[value=${how}]`);
};
const state = (p) => p.evaluate(async () => (await import('./js/sync.js')).status.state);
const sync = async (p) => {
  await p.evaluate(async () => { const s = await import('./js/sync.js'), st = await import('./js/store.js'); for (let i = 0; i < 40; i++) { await s.syncNow(); if (s.status.state === 'synced' && !st.pendingCount()) return; await new Promise((r) => setTimeout(r, 100)); } });
  assert.equal(await state(p), 'synced', await p.evaluate(async () => (await import('./js/sync.js')).status.message));
};
const put = (p, t) => p.evaluate(async (x) => { const s = await import('./js/store.js'); const old = s.get('txns', x.id); return s.saveTxn({ note: '', at: Date.now(), ...(old || {}), ...x }); }, t);
const book = (p) => p.evaluate(async () => { const s = await import('./js/store.js'); const l = s.ledger(); return { n: l.list.length, sales: l.list.reduce((a, t) => a + (t.type === 'sale' ? t.amount : 0), 0), out: l.outstanding, conflicts: s.live('audit').filter((a) => a.action === 'conflict').length, pending: s.pendingCount() }; });
const cash = (id, rs) => ({ id, type: 'sale', amount: rs * 100, cash: rs * 100, upi: 0, credit: 0 });
const offline = (p, v) => p.context().setOffline(v);
let n = 0;
const step = async (name, fn) => { try { await fn(); n++; console.log('  ok  ' + name); } catch (e) { console.error(`FAIL  ${name}\n${e.stack}`); process.exit(1); } };

const [A, B] = await Promise.all([phone(), phone()]);
await step('entries made before login are uploaded after login', async () => {
  await put(A, cash('s1', 100)); assert.equal(await state(A), 'signedout');
  await login(A, 'owner@example.com', 'up'); await A.waitForSelector('text=owner@example.com'); await sync(A);
  assert.equal((await book(A)).pending, 0);
});
await step('second phone logs in and receives everything', async () => { await login(B, 'owner@example.com', 'in'); await B.waitForSelector('text=owner@example.com'); await sync(B); assert.equal((await book(B)).sales, 10000); });
await step('offline entries wait, then upload once', async () => {
  await offline(A, true); await put(A, cash('s2', 50)); await put(A, cash('s3', 25)); await A.waitForTimeout(100);
  assert.equal(await state(A), 'pending'); assert.equal((await book(A)).pending, 2);
  await offline(A, false); await sync(A); await sync(B); assert.deepEqual(await book(B), { n: 3, sales: 17500, out: 0, conflicts: 0, pending: 0 });
});
await step('lost reply: cloud saved it but phone never heard. Retry makes no duplicate or conflict', async () => {
  let cut = 0;
  await A.route('**/documents:commit*', async (r) => { if (cut++) return r.continue(); await r.fetch(); await r.abort(); });
  await put(A, cash('s4', 10)); await sync(A); assert.ok(cut >= 1); await A.unroute('**/documents:commit*');
  await sync(B); const b = await book(B); assert.equal(b.n, 4); assert.equal(b.conflicts, 0); assert.equal((await book(A)).conflicts, 0);
});
await step('edit and delete travel to the other phone', async () => {
  await put(A, cash('s2', 60)); await A.evaluate(async () => (await import('./js/store.js')).deleteTxn('s3')); await sync(A); await sync(B);
  const b = await book(B); assert.equal(b.sales, 17000); assert.equal(b.n, 3);
});
await step('conflict: later edit wins, other version kept, owner can swap', async () => {
  await Promise.all([offline(A, true), offline(B, true)]);
  await put(B, cash('s1', 111)); await A.waitForTimeout(20); await put(A, cash('s1', 222));
  await offline(A, false); await sync(A); await offline(B, false); await sync(B); await sync(A);
  for (const p of [A, B]) { const s = await book(p); assert.equal(s.sales, 29200); assert.equal(s.conflicts, 1); }
  await A.evaluate(() => { location.hash = '#/conflicts'; }); await A.waitForSelector('text=₹111 → ₹222'); await A.click('[data-swap]'); await A.waitForSelector('text=Sab theek hai');
  await sync(A); await sync(B); assert.equal((await book(B)).sales, 18100);
});
await step('conflict the other way: phone that syncs last has the later edit', async () => {
  await Promise.all([offline(A, true), offline(B, true)]);
  await put(A, cash('s1', 300)); await A.waitForTimeout(20); await put(B, cash('s1', 400));
  await offline(A, false); await sync(A); await offline(B, false); await sync(B); await sync(A);
  for (const p of [A, B]) { const s = await book(p); assert.equal(s.sales, 47000); assert.equal(s.conflicts, 2); }
});
await step('delete against edit: nothing lost', async () => {
  await Promise.all([offline(A, true), offline(B, true)]);
  await put(A, cash('s1', 500)); await A.waitForTimeout(20); await B.evaluate(async () => (await import('./js/store.js')).deleteTxn('s1'));
  await offline(A, false); await sync(A); await offline(B, false); await sync(B); await sync(A);
  assert.equal((await book(A)).sales, 7000); assert.equal((await book(A)).conflicts, 3);
  await A.evaluate(async () => { const s = await import('./js/store.js'); const c = s.live('audit').filter((a) => a.action === 'conflict').sort((x, y) => y.at - x.at)[0]; await s.useOtherVersion(c.id); });
  await sync(A); await sync(B); assert.equal((await book(B)).sales, 57000);
});
await step('same repayment on two offline phones: udhaar flagged, not hidden', async () => {
  await A.evaluate(async () => { const s = await import('./js/store.js'); await s.saveCustomer({ id: 'c1', name: 'Mohan' }); await s.saveTxn({ id: 'u1', type: 'sale', amount: 50000, cash: 0, upi: 0, credit: 50000, customerId: 'c1', at: Date.now(), note: '' }); });
  await sync(A); await sync(B); await Promise.all([offline(A, true), offline(B, true)]);
  await put(A, { id: 'r1', type: 'repayment', amount: 50000, method: 'cash', customerId: 'c1' }); await put(B, { id: 'r2', type: 'repayment', amount: 50000, method: 'cash', customerId: 'c1' });
  await offline(A, false); await sync(A); await offline(B, false); await sync(B); await sync(A);
  await A.evaluate(() => { location.hash = '#/customer/c1'; }); await A.waitForSelector('text=Baqaya se zyada jama');
  await A.evaluate(async () => (await import('./js/store.js')).deleteTxn('r2')); await A.waitForSelector('text=Poora mila'); await sync(A);
});
await step('700 entries (more than one page) reach a new phone', async () => {
  await A.evaluate(async () => { const s = await import('./js/store.js'); await s.commit(Array.from({ length: 700 }, (_, i) => ({ entity: 'txns', rec: { id: 'bulk' + i, type: 'sale', amount: 100, cash: 100, upi: 0, credit: 0, at: Date.now(), note: '' } }))); });
  await A.evaluate(async () => { const s = await import('./js/sync.js'); await s.syncNow(); }); await sync(A);
  const C = await phone(); await login(C, 'owner@example.com', 'in'); await C.waitForSelector('text=owner@example.com'); await sync(C);
  assert.deepEqual(await book(C), await book(A)); await C.context().close();
});
await step('a different account cannot mix into this phone', async () => {
  await B.evaluate(async () => (await import('./js/sync.js')).signOut()); await B.evaluate(() => { location.hash = '#/home'; }); await B.evaluate(() => { location.hash = '#/settings'; });
  await login(B, 'other@example.com', 'up'); await B.waitForSelector('text=doosre account ka'); assert.equal(await state(B), 'failed');
});
await step('security rules: strangers, forged writes, erasing and audit edits are all denied', async () => {
  const api = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo';
  const tok = async (email) => (await (await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'secret-123', returnSecureToken: true }) })).json());
  const me = await tok('owner@example.com'), other = await tok('other@example.com');
  const root = `http://127.0.0.1:8080/v1/projects/demo-galla/databases/(default)/documents/users/${me.localId}`;
  const hit = async (path, method, t, body) => (await fetch(root + path, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t.idToken } : {}) }, body })).status;
  assert.equal(await hit('/txns/s1', 'GET', me), 200); assert.equal(await hit('/txns/s1', 'GET', other), 403); assert.equal(await hit('/txns/s1', 'GET'), 403);
  const forged = JSON.stringify({ fields: { id: { stringValue: 's1' }, rev: { integerValue: 99 } } });
  assert.equal(await hit('/txns/s1', 'PATCH', me, forged), 403); assert.equal(await hit('/txns/s1', 'DELETE', me), 403); assert.equal(await hit('/txns/x', 'PATCH', other, forged), 403);
  const audit = await A.evaluate(async () => (await import('./js/store.js')).live('audit')[0].id); assert.equal(await hit('/audit/' + audit, 'PATCH', me, forged), 403); assert.equal(await hit('/audit/' + audit, 'DELETE', me), 403);
});
console.log(`\n${n} sync checks passed`); server.closeAllConnections(); await browser.close(); process.exit(0);
