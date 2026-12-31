// Calendar dates are 'YYYY-MM-DD' strings; day arithmetic happens in UTC so DST never bites.
const DAY = 86400000;
export const toMs = (d) => Date.parse(d + 'T00:00:00Z');
export const addDays = (d, n) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
export const nightsBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
export const isDate = (d) =>
  typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(toMs(d)) && new Date(toMs(d)).toISOString().slice(0, 10) === d;
export const localToday = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

export function fmtDate(d, opts = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }).format(toMs(d));
}
export function fmtRange(a, b, withYear = false) {
  const sameMonth = a.slice(0, 7) === b.slice(0, 7);
  const y = withYear ? `, ${b.slice(0, 4)}` : '';
  return `${fmtDate(a)} – ${sameMonth ? Number(b.slice(8)) : fmtDate(b)}${y}`;
}
export function fmtTime(t) {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

function offsetAt(ms, tz) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(ms).map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
/** Instant (ms) of a wall-clock date + time in a time zone. */
export function zoned(date, time, tz = 'UTC') {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const first = wall - offsetAt(wall, tz);
  return wall - offsetAt(first, tz);
}
export function validTz(tz) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return Boolean(tz); } catch { return false; }
}
