// Money is ALWAYS stored as a whole number of paise (₹160.50 = 16050).
// Whole numbers add up exactly; decimals like 0.1 + 0.2 do not.
export const MAX_PAISE = 100_000_000 * 100; // ₹10 crore: catches typing mistakes

/** "1,250.50" -> 125050. Empty -> 0. Anything unclear -> null. */
export function parseRupees(text) {
  const s = String(text ?? '').replace(/[₹,\s]/g, '');
  if (s === '') return 0;
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  const [r, p = ''] = s.split('.');
  const paise = Number(r || 0) * 100 + Number(p.padEnd(2, '0'));
  return paise <= MAX_PAISE ? paise : null;
}

/** 12345600 -> "₹1,23,456" (paise shown only when there are any) */
export function fmt(paise) {
  const abs = Math.abs(paise);
  const n = (abs / 100).toLocaleString('en-IN', {
    minimumFractionDigits: abs % 100 ? 2 : 0, maximumFractionDigits: 2,
  });
  return `${paise < 0 ? '−' : ''}₹${n}`;
}
/** Plain number for input boxes and CSV: 16050 -> "160.50", 16000 -> "160" */
export const plain = (paise) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));

/** Calculator: "45+30×2" -> 10500 paise. × and ÷ go first. A trailing sign is ignored. */
export function calc(expr) {
  const s = expr.replace(/[÷×−+]$/, '');
  if (!s) return 0;
  const nums = s.split(/[÷×−+]/).map(Number), ops = s.match(/[÷×−+]/g) || [];
  const sum = [nums[0]];
  ops.forEach((op, i) => {
    const n = nums[i + 1];
    if (op === '×') sum.push(sum.pop() * n);
    else if (op === '÷') sum.push(sum.pop() / n);
    else sum.push(op === '−' ? -n : n);
  });
  const total = sum.reduce((a, b) => a + b, 0);
  return Number.isFinite(total) ? Math.round(+(total * 100).toPrecision(13)) : null;
}
