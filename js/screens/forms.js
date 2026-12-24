// Add / edit screens for all five kinds of entry.
import { html, $, $$, page, ask, toast, guard, back, confirmDelete } from '../ui.js';
import * as store from '../store.js';
import { fmt, plain, parseRupees } from '../money.js';
import { toInput, fromInput, dayKey, fmtDay, fmtTime } from '../time.js';

const TITLES = { sale: 'Sale / Bikri', supplier: 'Supplier payment', expense: 'Dukan ka kharcha', udhaar: 'Udhaar diya', repay: 'Udhaar wapas mila' };
const CATEGORIES = ['Chai / Nashta', 'Transport', 'Bijli', 'Dukan ka saman', 'Kiraya', 'Anya (Other)'];

const field = (label, input, hint) => html`<label class="field"><span>${label}</span>${input}${hint ? html`<small>${hint}</small>` : ''}</label>`;
const amountBox = (v) => html`<label class="bigamt"><span>Amount</span><div><i>₹</i><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" maxlength="14" value="${v ? plain(v) : ''}"></div></label>`;
const seg = (name, value, opts) => html`<div class="seg" role="radiogroup">${opts.map(([v, l]) => html`<label class="seg-${v}"><input type="radio" name="${name}" value="${v}" ${v === value ? 'checked' : ''}><span>${l}</span></label>`)}</div>`;
const customerBox = (t) => html`<div class="pick"><label class="field"><span id="custlabel">Customer ka naam</span>
  <input name="customer" autocomplete="off" maxlength="60" value="${t ? store.customerName(t) : ''}"></label><div class="sugg" id="sugg"></div>
  <div id="custinfo" class="info" hidden></div>
  <label class="field" id="mobilebox" hidden><span>Mobile (optional)</span><input name="mobile" inputmode="numeric" maxlength="10" autocomplete="off"></label></div>`;

const recentNames = (type, key) => {
  const seen = new Map();
  for (const t of store.ledger().list) if (t.type === type) { const k = store.nameKey(t[key]); seen.delete(k); seen.set(k, t[key]); }
  return [...seen.values()].reverse();
};

export function render(kind, t) {
  const edit = !!t;
  const method = t?.method || 'cash';
  const saleMode = !t ? 'cash' : t.cash === t.amount ? 'cash' : t.upi === t.amount ? 'upi' : t.credit === t.amount ? 'credit' : 'split';
  const cats = [...new Map([...CATEGORIES, ...recentNames('expense', 'category')].map((c) => [store.nameKey(c), c])).values()];
  const body = {
    sale: () => html`${seg('mode', saleMode, [['cash', 'Cash'], ['upi', 'UPI'], ['credit', 'Udhaar'], ['split', 'Alag-alag']])}
      <div id="split" class="split" hidden>${[['cash', 'Cash'], ['upi', 'UPI'], ['credit', 'Udhaar']].map(([k, l]) => html`<div><label class="field"><span>${l}</span><input name="s_${k}" inputmode="decimal" autocomplete="off" placeholder="0" value="${t && t[k] ? plain(t[k]) : ''}"></label><button type="button" class="btn small" data-rest="${k}">Baaki yahan</button></div>`)}<p id="splitmsg" role="status"></p></div>
      ${customerBox(t)}`,
    udhaar: () => html`${edit ? html`<p class="info">Purana baqaya (sale mein nahi ginta)</p>` : html`${seg('kindof', 'sale', [['sale', 'Saman diya'], ['old', 'Purana baqaya']])}<p class="hint" id="kindhint"></p>`}${customerBox(t)}`,
    repay: () => html`${customerBox(t)}<button type="button" class="btn small" id="full" hidden></button>${seg('method', method, [['cash', 'Cash mila'], ['upi', 'UPI se mila']])}`,
    supplier: () => html`${seg('method', method, [['cash', 'Cash diya'], ['upi', 'UPI se diya']])}<div class="pick">${field('Supplier ka naam', html`<input name="supplier" autocomplete="off" maxlength="60" value="${t?.supplier || ''}">`)}<div class="sugg" id="sugg"></div></div>`,
    expense: () => html`${seg('method', method, [['cash', 'Cash diya'], ['upi', 'UPI se diya']])}<div class="field"><span>Category</span><div class="chips" id="cats">${cats.map((c) => html`<button type="button" class="chip" data-cat="${c}">${c}</button>`)}</div></div>${field('Ya nayi category likhein', html`<input name="category" autocomplete="off" maxlength="40" value="${t?.category || ''}">`)}`,
  }[kind]();
  return page(edit ? `Badlein: ${TITLES[kind]}` : TITLES[kind], html`<form id="entry" class="form k-${kind}" novalidate autocomplete="off">
    ${amountBox(t?.amount)}${body}
    ${field(kind === 'supplier' ? 'Bill no. / note (optional)' : 'Note (optional)', html`<input name="note" maxlength="200" value="${t?.note || ''}">`)}
    ${field('Date aur time', html`<input type="datetime-local" name="at" value="${toInput(t?.at ?? Date.now())}" max="${toInput(Date.now() + 60000)}">`)}
    <div class="savebar">${edit ? html`<button type="button" class="btn danger-o" id="del">Delete</button>` : kind === 'sale' ? html`<button type="submit" class="btn" value="next">Save + agli</button>` : ''}<button type="submit" class="btn primary" value="done">${edit ? 'Badlav save karein' : 'Save'}</button></div>
  </form>`, { backTo: '#/home', action: html`<span></span>` });
}

/** "₹300 cash mila" style one-line description, used in confirms and toasts. */
export function describe(t) {
  const who = t.supplier || t.category || store.customerName(t);
  const label = { sale: 'Sale', oldcredit: 'Purana baqaya', repayment: 'Udhaar jama', supplier: 'Supplier', expense: 'Kharcha' }[t.type];
  return `${label} ${fmt(t.amount)}${who ? ' · ' + who : ''}`;
}
export async function removeTxn(t) {
  const closed = store.ledger().day(dayKey(t.at)).closed;
  const ok = await confirmDelete(describe(t), closed ? html`<p class="warn">${fmtDay(dayKey(t.at))} ka galla band ho chuka hai. Us din ka hisaab badal jayega aur report mein nishaan dikhega.</p>` : '');
  if (!ok) return false;
  await store.deleteTxn(t.id);
  toast('Entry delete ho gayi');
  return true;
}

export function mount(root, kind, t, preset = {}) {
  const form = $('#entry', root), f = form.elements;
  const id = t?.id || store.newId(), newCustId = store.newId();
  let picked = t?.customerId || preset.customerId || null;
  let atTouched = !!t;
  f.at.oninput = () => { atTouched = true; };
  const val = (n) => f[n]?.value.trim() ?? '';
  const nameOf = (cid) => store.getCustomer(cid)?.name || '';
  const balanceOf = (cid) => (store.ledger().customers.get(cid)?.balance || 0) + (t?.type === 'repayment' && t.customerId === cid ? t.amount : 0);
  const matched = () => {
    const n = val('customer');
    if (!n) return [];
    if (picked && store.nameKey(nameOf(picked)) === store.nameKey(n)) return [store.getCustomer(picked)];
    return store.findCustomers(n);
  };
  const needsCustomer = () => kind === 'repay' || kind === 'udhaar' || (kind === 'sale' && (val('mode') === 'credit' || (val('mode') === 'split' && (parseRupees(val('s_credit')) || 0) > 0)));

  /* suggestions while typing a customer or supplier name */
  const box = $('#sugg', root), nameInput = f.customer || f.supplier;
  function suggest() {
    const q = store.nameKey(nameInput.value);
    let list;
    if (kind === 'supplier') list = recentNames('supplier', 'supplier').filter((n) => store.nameKey(n).includes(q) && store.nameKey(n) !== q).map((n) => ({ v: n, l: n }));
    else {
      const bal = (c) => store.ledger().customers.get(c.id)?.balance || 0;
      const exact = matched();
      list = store.customers().filter((c) => (store.nameKey(c.name).includes(q) || (/\d{3}/.test(q) && c.mobile?.includes(q))) && !(exact.length === 1 && exact[0].id === c.id))
        .filter((c) => kind !== 'repay' || q || bal(c) > 0)
        .sort((a, b) => bal(b) - bal(a)).map((c) => ({ id: c.id, v: c.name, l: c.name, r: [c.mobile, bal(c) ? fmt(bal(c)) : ''].filter(Boolean).join(' · ') }));
      if (exact.length === 1) list = [];
    }
    const showIt = document.activeElement === nameInput && (q || kind === 'repay' || kind === 'supplier' || kind === 'udhaar');
    box.innerHTML = showIt ? html`${list.slice(0, 6).map((s) => html`<button type="button" data-id="${s.id || ''}" data-v="${s.v}"><span>${s.l}</span><small>${s.r || ''}</small></button>`)}` : '';
  }
  function custInfo() {
    if (!f.customer) return;
    const need = needsCustomer(), m = matched(), typed = val('customer');
    $('#custlabel', root).textContent = `Customer ka naam ${need ? '' : '(optional)'}`;
    const info = $('#custinfo', root);
    const c = m.length === 1 ? m[0] : null;
    info.hidden = !typed || (!c && !need);
    info.textContent = c ? `${c.name}: abhi baqaya ${fmt(balanceOf(c.id))}`
      : m.length > 1 ? 'Is naam ke kai customer hain. Upar list se chunein.'
      : kind === 'repay' ? 'Ye customer nahi mila. List se chunein.' : 'Naya customer banega';
    $('#mobilebox', root).hidden = !(need && typed && !m.length && kind !== 'repay');
    const full = $('#full', root);
    if (full) { const b = c ? balanceOf(c.id) : 0; full.hidden = b <= 0; full.textContent = `Poora baqaya ${fmt(b)}`; full.dataset.v = plain(Math.max(b, 0)); }
  }
  if (nameInput) {
    nameInput.oninput = () => { picked = null; suggest(); custInfo(); };
    nameInput.onfocus = suggest;
    nameInput.onblur = () => setTimeout(() => { box.innerHTML = ''; }, 200);
    box.onpointerdown = (e) => e.preventDefault(); // keep focus so the tap lands
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      nameInput.value = b.dataset.v; picked = b.dataset.id || null; box.innerHTML = ''; custInfo();
      if (!f.amount.value) f.amount.focus(); else nameInput.blur();
    };
    if (preset.customerId && f.customer) f.customer.value = nameOf(preset.customerId);
  }
  if ($('#full', root)) $('#full', root).onclick = (e) => { f.amount.value = e.target.dataset.v; };

  /* sale: payment mode and split */
  const parts = ['cash', 'upi', 'credit'];
  function splitInfo() {
    if (kind !== 'sale') return;
    $('#split', root).hidden = val('mode') !== 'split';
    const total = parseRupees(val('amount')), p = parts.map((k) => parseRupees(val('s_' + k)));
    const msg = $('#splitmsg', root);
    if (total === null || p.includes(null)) { msg.textContent = 'Amount sahi likhein'; msg.className = 'bad'; return; }
    const left = total - p[0] - p[1] - p[2];
    msg.textContent = left === 0 ? (total ? '✓ Jod barabar hai' : 'Pehle total amount likhein') : left > 0 ? `${fmt(left)} baaki hai` : `${fmt(-left)} zyada ho gaya`;
    msg.className = left === 0 && total ? 'good' : 'bad';
  }
  form.oninput = () => { splitInfo(); custInfo(); kindHint(); };
  $$('[data-rest]', root).forEach((b) => { b.onclick = () => {
    const k = b.dataset.rest;
    const others = parts.filter((x) => x !== k).reduce((n, x) => n + (parseRupees(val('s_' + x)) || 0), 0);
    f['s_' + k].value = plain(Math.max(0, (parseRupees(val('amount')) || 0) - others));
    splitInfo(); custInfo();
  }; });
  function kindHint() {
    const h = $('#kindhint', root);
    if (h) h.textContent = val('kindof') === 'old' ? 'Purani khata-bahi ka baqaya. Aaj ki sale mein NAHI judega.' : 'Aaj saman udhaar diya. Total sale mein judega, cash mein nahi.';
  }
  /* expense categories */
  const markCat = () => $$('.chip', root).forEach((c) => c.classList.toggle('on', store.nameKey(c.dataset.cat) === store.nameKey(f.category.value)));
  if (kind === 'expense') {
    $('#cats', root).onclick = (e) => { const c = e.target.closest('.chip'); if (c) { f.category.value = c.dataset.cat; markCat(); } };
    f.category.oninput = markCat; markCat();
  }
  if (!t && preset.amount) f.amount.value = preset.amount;
  splitInfo(); custInfo(); kindHint();
  if (!t) (preset.customerId || kind === 'sale' || kind === 'supplier' || kind === 'expense' ? f.amount : f.customer).focus();

  function read() {
    const fail = (m, el) => { el?.focus(); throw new store.UserError(m); };
    const amount = parseRupees(val('amount'));
    if (!amount) fail('Sahi amount likhein, jaise 160 ya 160.50', f.amount);
    const at = atTouched ? fromInput(val('at')) : Date.now();
    // An edit that leaves the minute alone keeps the original seconds, and so its order.
    const rec = { ...(t || { id }), amount, at: t && val('at') === toInput(t.at) ? t.at : at, note: val('note') };
    let newCustomer;
    if (f.customer) {
      const m = matched(), typed = store.normName(val('customer')), need = needsCustomer();
      delete rec.customerId; delete rec.customerName;
      if (need && !typed) fail('Customer ka naam likhein.', f.customer);
      if (m.length === 1) { rec.customerId = m[0].id; rec.customerName = m[0].name; }
      else if (m.length > 1 && need) fail('Is naam ke kai customer hain. List se chunein.', f.customer);
      else if (need && kind === 'repay') fail('Ye customer nahi mila. List se chunein.', f.customer);
      else if (need) { newCustomer = { id: newCustId, name: typed, mobile: val('mobile'), note: '' }; rec.customerId = newCustId; rec.customerName = typed; }
      else if (typed) rec.customerName = typed;
    }
    if (kind === 'sale' || (kind === 'udhaar' && !t && val('kindof') === 'sale')) {
      rec.type = 'sale';
      const mode = kind === 'udhaar' ? 'credit' : val('mode');
      for (const k of parts) {
        rec[k] = mode === 'split' ? parseRupees(val('s_' + k)) : mode === k ? amount : 0;
        if (rec[k] === null) fail('Split amount sahi likhein.', f['s_' + k]);
      }
    } else if (kind === 'udhaar') rec.type = 'oldcredit';
    else {
      rec.type = { repay: 'repayment', supplier: 'supplier', expense: 'expense' }[kind];
      rec.method = val('method');
      if (kind === 'supplier') rec.supplier = store.normName(recentNames('supplier', 'supplier').find((n) => store.nameKey(n) === store.nameKey(val('supplier'))) || val('supplier'));
      if (kind === 'expense') rec.category = store.normName(val('category'));
    }
    return { rec, newCustomer };
  }

  /** Questions worth stopping for. false = owner went back to fix something. */
  async function preCheck(rec) {
    const l = store.ledger();
    if (rec.type === 'repayment') {
      const dup = l.customers.get(rec.customerId)?.entries.find((x) => x.type === 'repayment' && x.id !== rec.id && x.amount === rec.amount && dayKey(x.at) === dayKey(rec.at));
      const same = t && t.amount === rec.amount && t.customerId === rec.customerId && dayKey(t.at) === dayKey(rec.at);
      if (dup && !same && !await ask({
        title: 'Kya ye dobara likh rahe hain?',
        body: html`<p>${store.customerName(rec)} se <b>${fmt(rec.amount)}</b> usi din ${fmtTime(dup.at)} par pehle hi jama ho chuka hai.</p>`,
        buttons: [{ label: 'Nahi, cancel', value: false }, { label: 'Haan, alag payment hai', value: true, kind: 'primary' }],
      })) return false;
    }
    const closed = [...new Set([dayKey(rec.at), t && dayKey(t.at)].filter(Boolean))].filter((k) => l.day(k).closed);
    if (closed.length && !await ask({
      title: 'Is din ka galla band ho chuka hai',
      body: html`<p>${closed.map((k) => fmtDay(k)).join(', ')} ka hisaab is entry se badal sakta hai. Gina hua cash waisa hi rahega, aur report mein "badlav hua" ka nishaan dikhega.</p>`,
      buttons: [{ label: 'Wapas', value: false }, { label: 'Phir bhi save karein', value: true, kind: 'primary' }],
    })) return false;
    return true;
  }

  let busy = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const next = e.submitter?.value === 'next';
    await guard(e.submitter, async () => {
      const { rec, newCustomer } = read();
      if (!await preCheck(rec)) return;
      try { await store.saveTxn(rec, { newCustomer }); }
      catch (err) {
        if (err.code !== 'OVERPAY') throw err;
        const extra = rec.amount - err.max;
        const choice = await ask({
          title: 'Baqaya se zyada paisa', body: html`<p>${err.message}</p>${err.max ? html`<p>Baaki ${fmt(extra)} ka kya karein?</p>` : ''}`,
          buttons: [{ label: 'Amount theek karunga', value: false }, ...(err.max ? [{ label: `Sirf ${fmt(err.max)} jama, ${fmt(extra)} wapas`, value: true, kind: 'primary' }] : [])],
        });
        if (!choice) { f.amount.focus(); return; }
        rec.amount = err.max;
        await store.saveTxn(rec, { newCustomer });
      }
      toast(`${describe(rec)} save ho gaya`, 'ok', t ? null : { label: 'Undo', run: () => guard(null, async () => { await store.deleteTxn(rec.id); toast('Entry hata di'); }) });
      if (next) document.dispatchEvent(new Event('rerender'));
      else back();
    });
    busy = false;
  };
  if (t) $('#del', root).onclick = (e) => guard(e.target, async () => { if (await removeTxn(t)) back(); });
}
