// Drives the real app in a phone-sized Chromium. Needs Playwright. Run: npm run test:e2e
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from '../../tools/serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const shots = new URL('./shots/', import.meta.url).pathname; mkdirSync(shots, { recursive: true });
const server = await serve(5180);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], timezoneId: 'America/New_York', acceptDownloads: true });
const p = await ctx.newPage(); p.setDefaultTimeout(5000);
const problems = [];
p.on('pageerror', (e) => problems.push(e.message));
p.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
const URL0 = 'http://localhost:5180/';
await p.goto(URL0);
await p.evaluate(() => navigator.serviceWorker.ready);

let passed = 0;
const step = async (name, fn) => {
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { await p.screenshot({ path: shots + 'FAIL.png' }); console.error(`FAIL  ${name}\n${e.stack}`); console.error('page errors:', problems); process.exit(1); }
};
const nav = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(60); };
const save = async () => { await p.click('button[value=done]'); };
const saved = () => p.waitForSelector('#toast.show.ok');
const dlg = (t) => p.click(`dialog button:has-text("${t}")`);
const today = () => p.evaluate(async () => { const s = await import('./js/store.js'), t = await import('./js/time.js'); const l = s.ledger(), d = l.day(t.dayKey()); return { ...d, outstanding: l.outstanding, total: l.list.length }; });
const add = async (kind, fields, seg) => {
  await nav('#/add/' + kind);
  if (seg) await p.check(`input[value=${seg}]`, { force: true });
  for (const [k, v] of Object.entries(fields)) await p.fill(`[name=${k}]`, v);
  await save();
};
const shot = async (n) => { await p.waitForTimeout(50); await p.screenshot({ path: `${shots}${n}.png`, fullPage: true }); };

await step('empty home asks for opening cash', async () => { await p.waitForSelector('text=Opening cash likhein'); });
await step('opening cash ₹1,000', async () => {
  await p.click('text=Opening cash likhein'); await p.fill('[name=opening]', '1000'); await p.click('text=Pakka karein'); await saved();
  assert.equal((await today()).expected, 100000);
});
await step('cash sale in 3 actions: tap, type, Save', async () => {
  await nav('#/home'); await p.click('text=Sale likhein'); await p.waitForSelector('.keys'); assert.equal(await p.locator('.op').count(), 0); for (const k of ['5', '00']) await p.click(`[data-k="${k}"]`); await shot('quick'); await p.evaluate(() => { const b = document.querySelector('[data-pay=cash]'); b.click(); b.click(); }); await p.waitForSelector('.qlast.ok'); assert.equal((await today()).count, 1);
  assert.equal((await today()).expected, 150000);
});
await step('quick UPI sale, Undo, and carry the amount to Udhaar/Split', async () => {
  await p.click('[data-k="7"]'); await p.click('[data-pay=upi]'); await p.waitForSelector('text=₹7 UPI save hua'); let d = await today(); assert.equal(d.saleUpi, 700); assert.equal(d.expected, 150000);
  await p.click('.qlast button'); await p.waitForSelector('text=hata di'); assert.equal((await today()).count, 1);
  await p.waitForTimeout(1050); await p.click('[data-pay=cash]'); await p.waitForSelector('#toast.bad'); await p.click('[data-k="9"]'); await p.click('#more'); assert.equal(await p.inputValue('[name=amount]'), '9');
  await nav('#/quick'); for (const [width, height] of [[340, 560], [412, 760]]) { await p.setViewportSize({ width, height }); assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), 'fits without scrolling ' + height); }
  await p.setViewportSize(devices['Pixel 7'].viewport);
});
await step('calculator is separate, saves nothing, and can send its answer to Sale', async () => {
  const n = (await today()).total; await nav('#/home'); await p.click('text=Calculator'); await p.waitForSelector('#use'); assert.equal(await p.locator('[data-pay]').count(), 0);
  for (const k of ['4', '5', '+', '3', '0', '×', '2', '=']) await p.click(`[data-k="${k}"]`); assert.equal(await p.innerText('#total'), '₹105'); await shot('calc');
  assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight)); assert.equal((await today()).total, n);
  await p.click('#use'); await p.waitForSelector('[data-pay]'); assert.equal(await p.innerText('#total'), '₹105'); await nav('#/calc'); await p.click('[data-k="8"]'); await p.click('[data-k="="]'); await p.click('[data-k="3"]'); assert.equal(await p.innerText('#total'), '₹3');
});
await step('UPI sale leaves the drawer alone', async () => { await add('sale', { amount: '500' }, 'upi'); await p.waitForTimeout(150); const d = await today(); assert.equal(d.expected, 150000); assert.equal(d.sales, 100000); });
await step('udhaar sale needs a name, then creates the customer', async () => {
  await add('sale', { amount: '1000' }, 'credit'); await p.waitForSelector('text=Customer ka naam likhein.');
  await p.fill('[name=customer]', '<b>Ramesh</b> Kumar'); await p.fill('[name=mobile]', '9876543210'); await save(); await p.waitForTimeout(150);
  const d = await today(); assert.equal(d.outstanding, 100000); assert.equal(d.expected, 150000); assert.equal(d.sales, 200000);
});
await step('names are shown as text, never run as HTML', async () => { await nav('#/udhaar'); await p.waitForSelector('text=<b>Ramesh</b> Kumar'); assert.equal(await p.locator('main b b').count(), 0); });
await step('split sale refuses a wrong total, accepts an exact one', async () => {
  await nav('#/add/sale'); await p.fill('[name=amount]', '500'); await p.check('input[value=split]', { force: true });
  await p.fill('[name=s_cash]', '200'); await p.fill('[name=s_credit]', '200'); await p.fill('[name=customer]', 'Sita');
  await save(); await p.waitForSelector('#toast.bad'); await p.waitForSelector('text=₹100 baaki hai'); await shot('split');
  await p.click('[data-rest=credit]'); await save(); await p.waitForTimeout(200);
  const d = await today(); assert.equal(d.expected, 170000); assert.equal(d.outstanding, 130000);
});
await step('cash repayment ₹300, using the suggestion list', async () => {
  await nav('#/add/repay'); await p.fill('[name=customer]', 'rame'); await p.click('#sugg button'); await p.fill('[name=amount]', '300'); await shot('repay'); await save(); await p.waitForTimeout(150);
  const d = await today(); assert.equal(d.expected, 200000); assert.equal(d.outstanding, 100000);
});
await step('same repayment again asks first', async () => {
  await add('repay', { customer: '<b>Ramesh</b> Kumar', amount: '300' }); await p.waitForSelector('text=dobara likh rahe'); await dlg('Nahi, cancel');
  assert.equal((await today()).outstanding, 100000);
});
await step('UPI repayment ₹300 leaves the drawer alone', async () => {
  await p.check('input[value=upi]', { force: true }); await save(); await dlg('Haan, alag payment'); await p.waitForTimeout(150);
  const d = await today(); assert.equal(d.expected, 200000); assert.equal(d.outstanding, 70000);
});
await step('overpayment asks, then takes only what is owed', async () => {
  await add('repay', { customer: '<b>Ramesh</b> Kumar', amount: '1000' }); await p.waitForSelector('text=Baqaya se zyada paisa'); await dlg('Sirf ₹400 jama'); await p.waitForTimeout(150);
  const d = await today(); assert.equal(d.outstanding, 30000); assert.equal(d.expected, 240000);
});
await step('supplier cash ₹1,000 / UPI ₹1,000, expense ₹200', async () => {
  await add('supplier', { amount: '1000', supplier: 'Gupta Traders' }); await p.waitForTimeout(120); assert.equal((await today()).expected, 140000);
  await add('supplier', { amount: '1000', supplier: 'gupta traders' }, 'upi'); await p.waitForTimeout(120); assert.equal((await today()).expected, 140000);
  await nav('#/add/expense'); await p.fill('[name=amount]', '200'); await p.click('.chip:has-text("Chai")'); await shot('expense'); await save(); await p.waitForTimeout(120); assert.equal((await today()).expected, 120000);
});
await step('double tap on Save makes one entry', async () => {
  const n = (await today()).total; await nav('#/add/sale'); await p.fill('[name=amount]', '10');
  await p.evaluate(() => { const b = document.querySelector('button[value=done]'); b.click(); b.click(); b.click(); }); await p.waitForTimeout(200);
  assert.equal((await today()).total, n + 1);
});
await step('Undo removes it', async () => { const n = (await today()).total; await p.click('#toast button'); await p.waitForTimeout(150); assert.equal((await today()).total, n - 1); });
await step('deleting an udhaar that is already repaid is refused', async () => {
  await nav('#/txns'); await p.fill('#q', 'ramesh'); await p.locator('.entry:has-text("₹1,000") .del').click(); await dlg('Haan, delete'); await p.waitForSelector('#toast.bad:has-text("minus")');
  assert.equal((await today()).outstanding, 30000); await p.click('#clear');
});
await step('supplier history joins both spellings', async () => { await nav('#/suppliers'); await p.click('text=Gupta Traders'); await p.waitForSelector('text=Kul diya'); assert.equal(await p.locator('.entry').count(), 2); });
await step('close the galla: ₹50 short', async () => {
  await nav('#/home'); await p.click('text=Galla band karein'); await p.fill('[name=actual]', '1150'); await p.waitForSelector('#diff:has-text("₹50 kam")'); await p.fill('#close [name=note]', 'chhutta'); await p.click('#close .primary'); await dlg('Haan, save'); await saved();
  const d = await today(); assert.equal(d.diff, -5000); await shot('galla');
});
await step('editing a closed day warns, recalculates and stays flagged', async () => {
  await nav('#/txns'); await p.selectOption('#type', 'expense'); await p.click('.ebody'); await p.fill('[name=amount]', '150'); await save(); await p.waitForSelector('text=galla band ho chuka'); await dlg('Phir bhi save'); await p.waitForTimeout(200);
  const d = await today(); assert.equal(d.expected, 125000); assert.equal(d.changedSinceClose, true); assert.equal(d.actual, 115000);
  await nav('#/audit'); await p.waitForSelector('text=Amount: ₹200 →'); await shot('audit'); await nav('#/txns'); await p.click('#clear');
});
await step('edit form opened without change saves nothing new', async () => {
  const before = await p.evaluate(async () => (await import('./js/store.js')).live('audit').length);
  await p.click('.entry:has-text("Gupta") .ebody >> nth=0'); await save(); await dlg('Phir bhi save'); await p.waitForTimeout(150);
  assert.equal(await p.evaluate(async () => (await import('./js/store.js')).live('audit').length), before);
});
await step('old entry: back-dated sale lands on the right day and month', async () => {
  await nav('#/add/sale'); await p.fill('[name=amount]', '700'); await p.fill('[name=at]', '2026-01-31T23:59'); await save(); await p.waitForTimeout(150);
  const r = await p.evaluate(async () => { const s = await import('./js/store.js'), l = await import('./js/ledger.js'); return ['2026-01-31', '2026-02-01'].map((d) => l.periodReport(s.ledger(), d, d).total.sales); });
  assert.deepEqual(r, [70000, 0]);
});
await step('register shows opening and closing rows; filters work', async () => {
  await nav('#/txns'); await shot('txns');
  for (const [v, n] of [['opening', 1], ['closing', 1], ['udhaar', 2], ['repayment', 3], ['supplier', 2]]) { await p.selectOption('#type', v); assert.equal(await p.locator('.entry').count(), n, v); }
  await p.selectOption('#type', ''); await p.selectOption('#method', 'upi'); assert.equal(await p.locator('.entry').count(), 3); await p.click('#clear');
});
await step('customer khata and statuses', async () => { await nav('#/udhaar'); await p.click('.chip:has-text("Poora mila")'); await p.click('text=Ramesh'); await p.waitForSelector('text=Kul wapas mila'); await shot('customer'); await nav('#/udhaar'); await p.click('.chip:has-text("Sab")'); await shot('udhaar'); });
await step('duplicate customer name refused', async () => { await nav('#/customer-edit/new'); await p.fill('[name=name]', ' SITA '); await p.click('.savebar .primary'); await p.waitForSelector('#toast.bad:has-text("pehle se hai")'); });
await step('reports and CSV', async () => {
  await nav('#/reports'); await p.waitForSelector('#ch-cash'); await p.locator('#ch-cash svg').click({ position: { x: 200, y: 60 } }); await shot('reports');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]); const t = readFileSync(await d.path(), 'utf8');
  assert.match(t, /Total sales,2500/); assert.match(t, /Total cash paid,1150/);
});
await step('reload keeps everything', async () => { const a = await today(); await p.reload(); await p.waitForSelector('main'); assert.deepEqual(await today(), a); });
let file;
await step('backup test and backup file', async () => {
  await nav('#/settings'); await p.click('#test'); await p.waitForSelector('text=Backup test pass'); await dlg('Theek hai');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#bk')]); file = shots + 'backup.json'; await d.saveAs(file); await shot('settings');
});
await step('damaged or foreign backup is refused, nothing changes', async () => {
  const a = await today(), good = readFileSync(file, 'utf8');
  for (const [n, t] of [['cut', good.slice(0, -50)], ['tampered', good.replace('"amount":50000', '"amount":60000')], ['foreign', '{}']]) {
    writeFileSync(shots + 'bad.json', t); await p.setInputFiles('#file', shots + 'bad.json'); await p.waitForSelector('#toast.bad'); await p.evaluate(() => { document.querySelector('#toast').className = ''; }); void n;
  }
  assert.deepEqual(await today(), a);
});
await step('replace restore brings the old book back exactly', async () => {
  const a = await today();
  await nav('#/txns'); await p.click('.entry:has-text("Chai") .del'); await dlg('Haan, delete'); await add('sale', { amount: '99' }); await dlg('Phir bhi save'); await p.waitForTimeout(200);
  assert.notEqual((await today()).expected, a.expected);
  await nav('#/settings'); await p.setInputFiles('#file', file); await p.click('dialog button:has-text("Badal dein")'); await p.waitForSelector('#typed'); assert.ok(await p.locator('dialog .danger').isDisabled());
  await p.fill('#typed', 'REPLACE'); await Promise.all([p.waitForEvent('download'), p.click('dialog .danger')]); await p.waitForSelector('#toast:has-text("Ho gaya")');
  assert.deepEqual(await today(), a);
});
await step('wipe, then merge restore on an empty phone', async () => {
  const a = await today();
  await p.click('#wipe'); await p.fill('#typed', 'delete'); await Promise.all([p.waitForEvent('download'), p.click('dialog .danger')]); await p.waitForSelector('text=Backup file mil gayi'); await dlg('Haan, data hatayein'); await p.waitForTimeout(300);
  assert.equal((await today()).total, 0);
  await p.setInputFiles('#file', file); await p.click('dialog button:has-text("Jodein")'); await p.waitForSelector('#toast:has-text("Ho gaya")');
  assert.deepEqual(await today(), a);
});
await step('OFFLINE: app opens, adds, edits, searches, survives restart', async () => {
  server.closeAllConnections(); await new Promise((r) => server.close(r)); await ctx.setOffline(true);
  await p.goto(URL0); await p.waitForSelector('.hero'); const n = (await today()).total;
  await add('sale', { amount: '42', note: 'offline' }); await dlg('Phir bhi save'); await p.waitForTimeout(200);
  await p.close(); const q = await ctx.newPage(); await q.goto(URL0 + '#/txns'); await q.waitForSelector('#q'); await q.fill('#q', 'offline'); assert.equal(await q.locator('.entry').count(), 1);
  assert.equal(await q.evaluate(async () => (await import('./js/store.js')).ledger().list.length), n + 1);
  await ctx.setOffline(false); await q.close();
});
await step('Chrome says the app can be installed', async () => {
  const s2 = await serve(5180); const q = await ctx.newPage(); await q.goto(URL0); const c = await ctx.newCDPSession(q);
  const { installabilityErrors } = await c.send('Page.getInstallabilityErrors'); assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), []);
  assert.deepEqual((await c.send('Page.getAppManifest')).errors, []); await q.goto(URL0 + '#/home'); await q.waitForSelector('.hero'); await q.screenshot({ path: shots + 'home.png', fullPage: true }); s2.closeAllConnections(); s2.close();
});
await step('no script or security-policy errors on any screen', async () => assert.deepEqual(problems, []));
console.log(`\n${passed} checks passed`);
await browser.close(); process.exit(0);
