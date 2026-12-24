// Dates. Every day boundary in the app is midnight in Asia/Kolkata, whatever
// the phone's own timezone is. India has no daylight saving, so a fixed
// +05:30 offset is exact.
const IST_OFFSET = 5.5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

const ist = (ms) => new Date(ms + IST_OFFSET).toISOString();

/** 1735000000000 -> "2024-12-24" */
export const dayKey = (ms = Date.now()) => ist(ms).slice(0, 10);
/** "2024-12-24" -> ms at 00:00 IST */
export const dayStart = (key) => Date.parse(key + 'T00:00:00Z') - IST_OFFSET;
export const addDays = (key, n) => dayKey(dayStart(key) + n * DAY_MS);

/** ms <-> value of <input type="datetime-local"> */
export const toInput = (ms) => ist(ms).slice(0, 16);
export const fromInput = (value) =>
  /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value || '') ? Date.parse(value.slice(0, 16) + ':00Z') - IST_OFFSET : NaN;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function fmtDay(key, { weekday = false } = {}) {
  const [y, m, d] = key.split('-').map(Number);
  const text = `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
  return weekday ? `${DAYS[new Date(key + 'T00:00:00Z').getUTCDay()]}, ${text}` : text;
}
export function fmtTime(ms) {
  const [h, m] = ist(ms).slice(11, 16).split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export const fmtDateTime = (ms) => `${fmtDay(dayKey(ms))}, ${fmtTime(ms)}`;
export const fmtMonth = (ym) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;

export function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` };
}
