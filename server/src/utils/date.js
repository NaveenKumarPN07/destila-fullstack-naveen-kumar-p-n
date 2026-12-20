// Calendar-date helpers. All dates are IST calendar dates stored as 'YYYY-MM-DD' strings,
// so there is no timezone arithmetic anywhere in the engine.
const MS = 86400000;
export const dayNum = (s) => Math.floor(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / MS);
export const dayStr = (n) => new Date(n * MS).toISOString().slice(0, 10);
export const addDays = (s, n) => dayStr(dayNum(s) + n);
export const diffDays = (a, b) => dayNum(a) - dayNum(b);
export const dateOf = (v) => (v === null || v === undefined || v === '' ? null : String(v).slice(0, 10));
export const monthOf = (s) => s.slice(0, 7);
export const isIsoDate = (s) => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(dayNum(s)) && dayStr(dayNum(s)) === s;
export function monthBounds(month) {
  const [y, m] = month.split('-').map(Number);
  const start = `${month}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { start, end: addDays(next, -1) };
}
// Converts a JS Date (instant) to its IST calendar date.
export const istDate = (d) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
